from __future__ import annotations

import asyncio
import json
import logging
import time
from collections import defaultdict, deque
from contextlib import asynccontextmanager
from typing import Any

from fastapi import FastAPI, File, Form, Header, HTTPException, Query, Request, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse

from apps.api.config import settings
from apps.api.schemas import CapabilitiesResponse, HtmlExportRequest, JobArtifactResponse
from engines.compression.compressor import compress_image_to_target, compress_pdf_adaptive
from engines.conversion.converter import (
    convert_pdf_to_docx_server,
    convert_pdf_to_excel_server,
    convert_pdf_to_images_server,
    convert_pdf_to_pptx_server,
    convert_pdf_to_text_server,
    convert_to_pdf_server,
    detect_libreoffice_binary,
    export_html_to_odt_server,
)
from engines.images.image_engine import (
    batch_convert_images_server,
    blur_faces_server,
    gif_studio_server,
    probe_image_capabilities,
    remove_background_server,
    resize_image_server,
    scan_document_image_server,
    upscale_and_restore_server,
)
from engines.ocr.ocr_engine import (
    RAPID_OCR_AVAILABLE,
    create_searchable_pdf_server,
    detect_tesseract_capabilities,
    run_ocr_server,
)
from engines.office.office_engine import parse_pptx_to_slides_json
from engines.pdf.pdf_engine import (
    clean_pdf_metadata_server,
    compare_pdfs_server,
    edit_pdf_text_server,
    extract_pdf_assets_server,
    inspect_pdf,
    merge_pdfs_server,
    protect_pdf_server,
    redact_pdf_permanently,
    repair_or_pdfa_server,
    split_pdf_server,
    unlock_pdf_server,
)
from engines.security.jobs import AnonymousJobStore
from engines.security.validation import validate_uploaded_bytes

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s %(message)s")
logger = logging.getLogger("crownprism.api")

job_store = AnonymousJobStore(
    storage_dir=settings.storage_dir,
    signing_secret=settings.signing_secret,
    ttl_seconds=settings.job_ttl_seconds,
    max_retention_seconds=settings.job_max_retention_seconds,
)

rate_buckets: dict[str, deque[float]] = defaultdict(deque)


async def _janitor_loop() -> None:
    while True:
        try:
            removed = job_store.sweep_expired()
            if removed > 0:
                logger.info("Cleaned up %d expired temporary job directories.", removed)
        except Exception:
            logger.warning("Temporary storage sweep encountered a non-fatal error.")
        await asyncio.sleep(60)


@asynccontextmanager
async def lifespan(_app: FastAPI):
    janitor_task = asyncio.create_task(_janitor_loop())
    try:
        yield
    finally:
        janitor_task.cancel()
        try:
            await janitor_task
        except asyncio.CancelledError:
            pass


app = FastAPI(
    title="CrownPrism Processing API",
    version="1.0.0",
    description="Privacy-first, anonymous, temporary-storage universal file processing engine for CrownPrism.",
    openapi_url="/api/v1/openapi.json",
    docs_url="/docs",
    lifespan=lifespan,
)

configured_origins = [
    origin.strip().rstrip("/")
    for origin in settings.web_origin.split(",")
    if origin.strip()
]
dev_origins = (
    [
        "http://127.0.0.1:3000",
        "http://localhost:3000",
        "http://127.0.0.1:3010",
        "http://localhost:3010",
    ]
    if settings.env != "production"
    else []
)
cors_origins = list(dict.fromkeys([*configured_origins, *dev_origins]))

app.add_middleware(
    CORSMiddleware,
    allow_origins=cors_origins,
    allow_origin_regex=settings.allow_origin_regex.strip() or None,
    allow_credentials=False,
    allow_methods=["GET", "POST", "DELETE", "OPTIONS"],
    allow_headers=["Content-Type", "X-Job-Token", "Accept"],
    expose_headers=["Content-Disposition"],
)


@app.middleware("http")
async def security_and_rate_limit_middleware(request: Request, call_next):
    client_ip = request.client.host if request.client else "unknown"
    now = time.time()
    bucket = rate_buckets[client_ip]
    while bucket and now - bucket[0] > 60.0:
        bucket.popleft()
    if len(bucket) >= settings.rate_limit_per_minute:
        return JSONResponse(status_code=429, content={"detail": "Rate limit exceeded. Please wait briefly."})
    bucket.append(now)

    response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    if request.url.path.startswith("/api/"):
        response.headers["X-Frame-Options"] = "DENY"
    response.headers["Referrer-Policy"] = "no-referrer"
    response.headers["Cache-Control"] = "no-store"
    return response


async def _read_upload(upload: UploadFile, allowed_formats: set[str] | None = None) -> tuple[str, bytes, list[str]]:
    raw = await upload.read()
    filename = upload.filename or "upload.bin"
    try:
        report = validate_uploaded_bytes(raw, filename, allowed_formats=allowed_formats, max_bytes=settings.max_upload_bytes)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    return report.sanitized_name, raw, report.warnings


def _persist_artifact(
    data: bytes,
    filename: str,
    mime_type: str,
    original_size: int | None = None,
    saved_percent: float | None = None,
    width: int | None = None,
    height: int | None = None,
    page_count: int | None = None,
    quality_applied: int | None = None,
    warnings: list[str] | None = None,
    constraint_message: str | None = None,
    metadata: dict[str, Any] | None = None,
    ttl_override: int | None = None,
) -> JobArtifactResponse:
    record, token = job_store.create_job_output(
        output_bytes=data,
        filename=filename,
        mime_type=mime_type,
        metadata=metadata,
        ttl_override_seconds=ttl_override,
    )
    return JobArtifactResponse(
        job_id=record.job_id,
        job_token=token,
        filename=record.output_filename,
        mime_type=record.mime_type,
        size=record.size,
        original_size=original_size,
        saved_percent=saved_percent,
        width=width,
        height=height,
        page_count=page_count,
        quality_applied=quality_applied,
        download_url=f"/api/v1/jobs/{record.job_id}/download",
        expires_at=job_store.iso_timestamp(record.expires_at),
        warnings=warnings or [],
        constraint_message=constraint_message,
        metadata=metadata or {},
    )


@app.get("/api/v1/health")
def health() -> dict[str, str]:
    return {"status": "ok", "service": "crownprism-api"}


@app.get("/api/v1/capabilities", response_model=CapabilitiesResponse)
def capabilities() -> CapabilitiesResponse:
    img_caps = probe_image_capabilities()
    tess_ok, tess_langs = detect_tesseract_capabilities()
    return CapabilitiesResponse(
        status="ok",
        libreOfficeAvailable=detect_libreoffice_binary() is not None,
        tesseractAvailable=tess_ok,
        tesseractLanguages=tess_langs,
        rapidOcrAvailable=RAPID_OCR_AVAILABLE,
        heifAvailable=bool(img_caps["heif_available"]),
        avifAvailable=bool(img_caps["avif_available"]),
        supportedImageInputs=list(img_caps["supported_inputs"]),
        supportedImageOutputs=list(img_caps["supported_outputs"]),
        maxUploadBytes=settings.max_upload_bytes,
        jobTtlSeconds=settings.job_ttl_seconds,
    )


@app.post("/api/v1/inspect")
async def inspect_endpoint(file: UploadFile = File(...), password: str = Form(default="")) -> dict[str, Any]:
    raw = await file.read()
    filename = file.filename or "upload.bin"
    try:
        report = validate_uploaded_bytes(raw, filename, max_bytes=settings.max_upload_bytes)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    details: dict[str, Any] = {
        "filename": report.filename,
        "sanitized_name": report.sanitized_name,
        "size": report.size,
        "detected_format": report.detected_format,
        "declared_extension": report.declared_extension,
        "extension_mismatch": report.extension_mismatch,
        "mime_type": report.mime_type,
        "warnings": list(report.warnings),
    }
    if report.detected_format == "pdf":
        details["pdf"] = inspect_pdf(raw, password=password)
    return details


@app.get("/api/v1/jobs/{job_id}/download")
def download_job(
    job_id: str,
    x_job_token: str | None = Header(default=None),
    token: str | None = Query(default=None),
):
    provided = x_job_token or token
    if not provided:
        raise HTTPException(status_code=401, detail="Job access token is required.")
    try:
        record, payload_path = job_store.authorize_and_get(job_id, provided)
    except FileNotFoundError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    except PermissionError as exc:
        raise HTTPException(status_code=403, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    return FileResponse(
        path=payload_path,
        media_type=record.mime_type,
        filename=record.output_filename,
    )


@app.delete("/api/v1/jobs/{job_id}")
def delete_job(
    job_id: str,
    x_job_token: str | None = Header(default=None),
    token: str | None = Query(default=None),
) -> dict[str, Any]:
    provided = x_job_token or token
    if not provided:
        raise HTTPException(status_code=401, detail="Job access token is required.")
    try:
        deleted = job_store.delete_job(job_id, provided)
    except PermissionError as exc:
        raise HTTPException(status_code=403, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    return {"deleted": deleted, "job_id": job_id}


@app.post("/api/v1/pdf/merge", response_model=JobArtifactResponse)
async def api_pdf_merge(
    files: list[UploadFile] = File(...),
    preserve_bookmarks: bool = Form(default=True),
) -> JobArtifactResponse:
    loaded: list[tuple[str, bytes]] = []
    warnings: list[str] = []
    total_size = 0
    for f in files:
        name, data, w = await _read_upload(f, {"pdf"})
        loaded.append((name, data))
        warnings.extend(w)
        total_size += len(data)
    try:
        res = merge_pdfs_server(loaded, preserve_bookmarks=preserve_bookmarks)
    except Exception as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    return _persist_artifact(
        res.data, res.filename, res.mime_type, original_size=total_size, page_count=res.page_count, warnings=warnings + res.warnings
    )


@app.post("/api/v1/pdf/split", response_model=JobArtifactResponse)
async def api_pdf_split(
    file: UploadFile = File(...),
    mode: str = Form(default="ranges"),
    expression: str = Form(default="1"),
    every_n: int = Form(default=1),
    max_size_kb: int = Form(default=500),
) -> JobArtifactResponse:
    name, data, warnings = await _read_upload(file, {"pdf"})
    try:
        res = split_pdf_server(data, name, mode=mode, expression=expression, every_n=every_n, max_size_kb=max_size_kb)
    except Exception as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    return _persist_artifact(
        res.data,
        res.filename,
        res.mime_type,
        original_size=len(data),
        page_count=res.page_count,
        warnings=warnings + res.warnings,
        metadata=res.metadata,
    )


@app.post("/api/v1/pdf/compress", response_model=JobArtifactResponse)
async def api_pdf_compress(
    file: UploadFile = File(...),
    preset: str = Form(default="balanced"),
    target_size_kb: int = Form(default=0),
    image_dpi: int = Form(default=150),
    jpeg_quality: int = Form(default=75),
    grayscale: bool = Form(default=False),
    strip_metadata: bool = Form(default=True),
    linearize: bool = Form(default=True),
) -> JobArtifactResponse:
    name, data, warnings = await _read_upload(file, {"pdf"})
    try:
        res = compress_pdf_adaptive(
            data,
            name,
            preset=preset,
            target_max_bytes=max(0, target_size_kb) * 1024,
            image_dpi=image_dpi,
            jpeg_quality=jpeg_quality,
            grayscale=grayscale,
            strip_metadata=strip_metadata,
            linearize=linearize,
        )
    except Exception as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    return _persist_artifact(
        res.data,
        res.filename,
        res.mime_type,
        original_size=res.original_size,
        saved_percent=res.saved_percent,
        quality_applied=res.quality_applied,
        warnings=warnings + res.warnings,
        constraint_message=res.constraint_message,
        metadata=res.metadata,
    )


@app.post("/api/v1/pdf/protect", response_model=JobArtifactResponse)
async def api_pdf_protect(
    file: UploadFile = File(...),
    user_password: str = Form(...),
    owner_password: str = Form(default=""),
    allow_print: bool = Form(default=True),
    allow_copy: bool = Form(default=False),
    allow_modify: bool = Form(default=False),
) -> JobArtifactResponse:
    name, data, warnings = await _read_upload(file, {"pdf"})
    try:
        res = protect_pdf_server(
            data,
            name,
            user_password=user_password,
            owner_password=owner_password,
            allow_print=allow_print,
            allow_copy=allow_copy,
            allow_modify=allow_modify,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    return _persist_artifact(
        res.data,
        res.filename,
        res.mime_type,
        original_size=len(data),
        page_count=res.page_count,
        warnings=warnings + res.warnings,
        metadata=res.metadata,
    )


@app.post("/api/v1/pdf/unlock", response_model=JobArtifactResponse)
async def api_pdf_unlock(
    file: UploadFile = File(...),
    password: str = Form(...),
    new_password: str = Form(default=""),
) -> JobArtifactResponse:
    name, data, warnings = await _read_upload(file, {"pdf"})
    try:
        res = unlock_pdf_server(data, name, password=password, new_password=new_password)
    except PermissionError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    return _persist_artifact(
        res.data,
        res.filename,
        res.mime_type,
        original_size=len(data),
        page_count=res.page_count,
        warnings=warnings + res.warnings,
        metadata=res.metadata,
    )


@app.post("/api/v1/pdf/metadata/clean", response_model=JobArtifactResponse)
async def api_pdf_clean_metadata(
    file: UploadFile = File(...),
    remove_annotations: bool = Form(default=False),
    flatten_forms: bool = Form(default=False),
) -> JobArtifactResponse:
    name, data, warnings = await _read_upload(file, {"pdf"})
    try:
        res = clean_pdf_metadata_server(data, name, remove_annotations=remove_annotations, flatten_forms=flatten_forms)
    except Exception as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    return _persist_artifact(
        res.data, res.filename, res.mime_type, original_size=len(data), page_count=res.page_count, warnings=warnings + res.warnings
    )


@app.post("/api/v1/pdf/repair", response_model=JobArtifactResponse)
async def api_pdf_repair(
    file: UploadFile = File(...),
    operation: str = Form(default="repair"),
) -> JobArtifactResponse:
    name, data, warnings = await _read_upload(file, {"pdf"})
    try:
        res = repair_or_pdfa_server(data, name, operation=operation)
    except Exception as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    return _persist_artifact(
        res.data,
        res.filename,
        res.mime_type,
        original_size=len(data),
        page_count=res.page_count,
        warnings=warnings + res.warnings,
        metadata=res.metadata,
    )


@app.post("/api/v1/pdf/redact", response_model=JobArtifactResponse)
async def api_pdf_redact(
    file: UploadFile = File(...),
    terms: str = Form(default=""),
    boxes_json: str = Form(default="[]"),
    case_sensitive: bool = Form(default=False),
) -> JobArtifactResponse:
    name, data, warnings = await _read_upload(file, {"pdf"})
    term_list = [t.strip() for t in terms.split(",") if t.strip()]
    try:
        box_list = json.loads(boxes_json) if boxes_json.strip() else []
    except json.JSONDecodeError as exc:
        raise HTTPException(status_code=400, detail="Invalid redaction boxes JSON.") from exc
    try:
        res = redact_pdf_permanently(data, name, terms=term_list, boxes=box_list, case_sensitive=case_sensitive)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    return _persist_artifact(
        res.data,
        res.filename,
        res.mime_type,
        original_size=len(data),
        page_count=res.page_count,
        warnings=warnings + res.warnings,
        metadata=res.metadata,
    )


@app.post("/api/v1/pdf/edit-text", response_model=JobArtifactResponse)
async def api_pdf_edit_text(
    file: UploadFile = File(...),
    edits_json: str = Form(default="[]"),
) -> JobArtifactResponse:
    name, data, warnings = await _read_upload(file, {"pdf"})
    try:
        edits = json.loads(edits_json) if edits_json.strip() else []
    except json.JSONDecodeError as exc:
        raise HTTPException(status_code=400, detail="Invalid text edits JSON.") from exc
    try:
        res = edit_pdf_text_server(data, name, edits=edits)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    return _persist_artifact(
        res.data,
        res.filename,
        res.mime_type,
        original_size=len(data),
        page_count=res.page_count,
        warnings=warnings + res.warnings,
        metadata=res.metadata,
    )


@app.post("/api/v1/pdf/compare")
async def api_pdf_compare(
    file_a: UploadFile = File(...),
    file_b: UploadFile = File(...),
) -> dict[str, Any]:
    _, data_a, _ = await _read_upload(file_a, {"pdf"})
    _, data_b, _ = await _read_upload(file_b, {"pdf"})
    try:
        return compare_pdfs_server(data_a, data_b)
    except Exception as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@app.post("/api/v1/pdf/extract", response_model=JobArtifactResponse)
async def api_pdf_extract(
    file: UploadFile = File(...),
    asset_type: str = Form(default="images"),
) -> JobArtifactResponse:
    name, data, warnings = await _read_upload(file, {"pdf"})
    try:
        res = extract_pdf_assets_server(data, name, asset_type=asset_type)
    except Exception as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    return _persist_artifact(
        res.data,
        res.filename,
        res.mime_type,
        original_size=len(data),
        page_count=res.page_count,
        warnings=warnings + res.warnings,
        metadata=res.metadata,
    )


@app.post("/api/v1/convert/to-pdf", response_model=JobArtifactResponse)
async def api_convert_to_pdf(
    file: UploadFile = File(...),
    paper_size: str = Form(default="a4"),
) -> JobArtifactResponse:
    name, data, warnings = await _read_upload(file)
    try:
        res = convert_to_pdf_server(data, name, paper_size=paper_size)
    except Exception as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    return _persist_artifact(
        res.data,
        res.filename,
        res.mime_type,
        original_size=len(data),
        warnings=warnings + res.warnings,
        metadata=res.metadata,
    )


@app.post("/api/v1/convert/pdf-to-word", response_model=JobArtifactResponse)
async def api_pdf_to_word(
    file: UploadFile = File(...),
    mode: str = Form(default="editable"),
) -> JobArtifactResponse:
    name, data, warnings = await _read_upload(file, {"pdf"})
    try:
        res = convert_pdf_to_docx_server(data, name, mode=mode)
    except Exception as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    return _persist_artifact(
        res.data,
        res.filename,
        res.mime_type,
        original_size=len(data),
        warnings=warnings + res.warnings,
        metadata=res.metadata,
    )


@app.post("/api/v1/convert/pdf-to-excel", response_model=JobArtifactResponse)
async def api_pdf_to_excel(
    file: UploadFile = File(...),
    output_format: str = Form(default="xlsx"),
) -> JobArtifactResponse:
    name, data, warnings = await _read_upload(file, {"pdf"})
    try:
        res = convert_pdf_to_excel_server(data, name, output_format=output_format)
    except Exception as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    return _persist_artifact(
        res.data,
        res.filename,
        res.mime_type,
        original_size=len(data),
        warnings=warnings + res.warnings,
        metadata=res.metadata,
    )


@app.post("/api/v1/convert/pdf-to-pptx", response_model=JobArtifactResponse)
async def api_pdf_to_pptx(
    file: UploadFile = File(...),
    mode: str = Form(default="editable"),
) -> JobArtifactResponse:
    name, data, warnings = await _read_upload(file, {"pdf"})
    try:
        res = convert_pdf_to_pptx_server(data, name, mode=mode)
    except Exception as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    return _persist_artifact(
        res.data,
        res.filename,
        res.mime_type,
        original_size=len(data),
        warnings=warnings + res.warnings,
        metadata=res.metadata,
    )


@app.post("/api/v1/convert/pdf-to-images", response_model=JobArtifactResponse)
async def api_pdf_to_images(
    file: UploadFile = File(...),
    image_format: str = Form(default="jpg"),
    dpi: int = Form(default=150),
    quality: int = Form(default=88),
    pages: str = Form(default=""),
) -> JobArtifactResponse:
    name, data, warnings = await _read_upload(file, {"pdf"})
    try:
        res = convert_pdf_to_images_server(
            data, name, image_format=image_format, dpi=dpi, quality=quality, pages_expr=pages
        )
    except Exception as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    return _persist_artifact(
        res.data,
        res.filename,
        res.mime_type,
        original_size=len(data),
        warnings=warnings + res.warnings,
        metadata=res.metadata,
    )


@app.post("/api/v1/convert/pdf-to-text", response_model=JobArtifactResponse)
async def api_pdf_to_text(
    file: UploadFile = File(...),
    output_format: str = Form(default="txt"),
) -> JobArtifactResponse:
    name, data, warnings = await _read_upload(file, {"pdf"})
    try:
        res = convert_pdf_to_text_server(data, name, fmt=output_format)
    except Exception as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    return _persist_artifact(
        res.data, res.filename, res.mime_type, original_size=len(data), warnings=warnings + res.warnings
    )


@app.post("/api/v1/convert/html-to-pdf", response_model=JobArtifactResponse)
def api_html_to_pdf(payload: HtmlExportRequest) -> JobArtifactResponse:
    res = convert_to_pdf_server(payload.html.encode("utf-8"), f"{payload.title}.html", paper_size=payload.paper_size)
    return _persist_artifact(res.data, res.filename, res.mime_type, warnings=res.warnings)


@app.post("/api/v1/convert/html-to-odt", response_model=JobArtifactResponse)
def api_html_to_odt(payload: HtmlExportRequest) -> JobArtifactResponse:
    res = export_html_to_odt_server(payload.html, title=payload.title)
    return _persist_artifact(res.data, res.filename, res.mime_type)


@app.post("/api/v1/office/parse-pptx")
async def api_parse_pptx(file: UploadFile = File(...)) -> dict[str, Any]:
    _, data, warnings = await _read_upload(file, {"pptx"})
    try:
        slides = parse_pptx_to_slides_json(data)
    except Exception as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    return {"slides": slides, "warnings": warnings}


@app.post("/api/v1/images/convert", response_model=JobArtifactResponse)
async def api_images_convert(
    files: list[UploadFile] = File(...),
    target_format: str = Form(default="jpg"),
    quality: int = Form(default=90),
    background_color: str = Form(default="#FFFFFF"),
    strip_metadata: bool = Form(default=True),
    dpi: int = Form(default=300),
    name_pattern: str = Form(default="{name}"),
) -> JobArtifactResponse:
    if len(files) > 100:
        raise HTTPException(status_code=400, detail="Maximum 100 images per batch.")
    caps = probe_image_capabilities()
    allowed = set(caps["supported_inputs"])
    loaded: list[tuple[str, bytes]] = []
    warnings: list[str] = []
    for f in files:
        name, data, w = await _read_upload(f, allowed)
        loaded.append((name, data))
        warnings.extend(w)
    try:
        res = batch_convert_images_server(
            loaded,
            target_format=target_format,
            quality=quality,
            background_color=background_color,
            strip_metadata=strip_metadata,
            dpi=dpi,
            name_pattern=name_pattern,
        )
    except Exception as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    return _persist_artifact(
        res.data,
        res.filename,
        res.mime_type,
        original_size=res.original_size,
        width=res.width or None,
        height=res.height or None,
        warnings=list(dict.fromkeys(warnings + res.warnings)),
        metadata=res.metadata,
    )


@app.post("/api/v1/images/resize", response_model=JobArtifactResponse)
async def api_images_resize(
    file: UploadFile = File(...),
    width: int = Form(...),
    height: int = Form(...),
    fit: str = Form(default="contain"),
    prevent_enlargement: bool = Form(default=False),
    background_color: str = Form(default="#FFFFFF"),
    output_format: str = Form(default="jpg"),
    quality: int = Form(default=90),
) -> JobArtifactResponse:
    name, data, warnings = await _read_upload(file)
    try:
        res = resize_image_server(
            data,
            name,
            width=width,
            height=height,
            fit=fit,
            prevent_enlargement=prevent_enlargement,
            background_color=background_color,
            output_format=output_format,
            quality=quality,
        )
    except Exception as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    return _persist_artifact(
        res.data,
        res.filename,
        res.mime_type,
        original_size=res.original_size,
        width=res.width,
        height=res.height,
        warnings=warnings + res.warnings,
    )


@app.post("/api/v1/images/compress", response_model=JobArtifactResponse)
async def api_images_compress(
    file: UploadFile = File(...),
    target_size_kb: int = Form(default=50),
    min_size_kb: int = Form(default=0),
    output_format: str = Form(default="jpg"),
    allow_resize: bool = Form(default=True),
    background_color: str = Form(default="#FFFFFF"),
) -> JobArtifactResponse:
    name, data, warnings = await _read_upload(file)
    try:
        res = compress_image_to_target(
            data,
            name,
            target_max_bytes=target_size_kb * 1024,
            target_min_bytes=min_size_kb * 1024,
            output_format=output_format,
            allow_resize=allow_resize,
            background_color=background_color,
        )
    except Exception as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    return _persist_artifact(
        res.data,
        res.filename,
        res.mime_type,
        original_size=res.original_size,
        saved_percent=res.saved_percent,
        width=res.width,
        height=res.height,
        quality_applied=res.quality_applied,
        warnings=warnings + res.warnings,
        constraint_message=res.constraint_message,
        metadata=res.metadata,
    )


@app.post("/api/v1/images/remove-background", response_model=JobArtifactResponse)
async def api_remove_background(
    file: UploadFile = File(...),
    mode: str = Form(default="auto_subject"),
    replacement_bg: str = Form(default="transparent"),
) -> JobArtifactResponse:
    name, data, warnings = await _read_upload(file)
    try:
        res = remove_background_server(data, name, mode=mode, replacement_bg=replacement_bg)
    except Exception as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    return _persist_artifact(
        res.data,
        res.filename,
        res.mime_type,
        original_size=res.original_size,
        width=res.width,
        height=res.height,
        warnings=warnings + res.warnings,
    )


@app.post("/api/v1/images/upscale", response_model=JobArtifactResponse)
async def api_upscale_image(
    file: UploadFile = File(...),
    scale: int = Form(default=2),
    denoise: bool = Form(default=True),
    restore_contrast: bool = Form(default=True),
) -> JobArtifactResponse:
    name, data, warnings = await _read_upload(file)
    try:
        res = upscale_and_restore_server(data, name, scale=scale, denoise=denoise, restore_contrast=restore_contrast)
    except Exception as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    return _persist_artifact(
        res.data,
        res.filename,
        res.mime_type,
        original_size=res.original_size,
        width=res.width,
        height=res.height,
        warnings=warnings + res.warnings,
    )


@app.post("/api/v1/images/face-blur", response_model=JobArtifactResponse)
async def api_face_blur(
    file: UploadFile = File(...),
    style: str = Form(default="pixelate"),
    strength: int = Form(default=25),
) -> JobArtifactResponse:
    name, data, warnings = await _read_upload(file)
    try:
        res = blur_faces_server(data, name, style=style, strength=strength)
    except Exception as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    return _persist_artifact(
        res.data,
        res.filename,
        res.mime_type,
        original_size=res.original_size,
        width=res.width,
        height=res.height,
        warnings=warnings + res.warnings,
        metadata=res.metadata,
    )


@app.post("/api/v1/images/gif", response_model=JobArtifactResponse)
async def api_gif_studio(
    files: list[UploadFile] = File(...),
    mode: str = Form(default="create"),
    duration_ms: int = Form(default=250),
    colors: int = Form(default=128),
) -> JobArtifactResponse:
    loaded: list[tuple[str, bytes]] = []
    warnings: list[str] = []
    for f in files:
        name, data, w = await _read_upload(f)
        loaded.append((name, data))
        warnings.extend(w)
    try:
        res = gif_studio_server(loaded, mode=mode, duration_ms=duration_ms, colors=colors)
    except Exception as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    return _persist_artifact(
        res.data,
        res.filename,
        res.mime_type,
        original_size=res.original_size,
        width=res.width or None,
        height=res.height or None,
        warnings=warnings + res.warnings,
        metadata=res.metadata,
    )


@app.post("/api/v1/images/scan", response_model=JobArtifactResponse)
async def api_scan_document(
    file: UploadFile = File(...),
    scan_mode: str = Form(default="bw"),
    auto_crop: bool = Form(default=True),
) -> JobArtifactResponse:
    name, data, warnings = await _read_upload(file)
    try:
        res = scan_document_image_server(data, name, scan_mode=scan_mode, auto_crop=auto_crop)
    except Exception as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    return _persist_artifact(
        res.data,
        res.filename,
        res.mime_type,
        original_size=res.original_size,
        width=res.width,
        height=res.height,
        warnings=warnings + res.warnings,
    )


@app.post("/api/v1/ocr/extract")
async def api_ocr_extract(
    file: UploadFile = File(...),
    language: str = Form(default="eng"),
) -> dict[str, Any]:
    name, data, warnings = await _read_upload(file)
    try:
        result = run_ocr_server(data, name, language=language)
        result["warnings"] = warnings
        return result
    except Exception as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@app.post("/api/v1/ocr/searchable-pdf", response_model=JobArtifactResponse)
async def api_ocr_searchable_pdf(
    file: UploadFile = File(...),
    language: str = Form(default="eng"),
) -> JobArtifactResponse:
    name, data, warnings = await _read_upload(file)
    try:
        pdf_bytes, out_name, meta = create_searchable_pdf_server(data, name, language=language)
    except Exception as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    return _persist_artifact(
        pdf_bytes,
        out_name,
        "application/pdf",
        original_size=len(data),
        page_count=int(meta.get("page_count", 1)),
        warnings=warnings,
        metadata=meta,
    )
