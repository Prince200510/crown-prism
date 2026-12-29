from __future__ import annotations

import base64
import difflib
import io
import json
import re
import zipfile
from dataclasses import dataclass, field
from typing import Any

import numpy as np
import pdfplumber
import pikepdf
import pypdfium2 as pdfium
from PIL import Image, ImageChops, ImageDraw
from reportlab.pdfgen import canvas as rl_canvas

from engines.security.validation import (
    EXECUTABLE_EXTENSIONS,
    extract_extension,
    parse_page_expression,
    sanitize_filename,
)


@dataclass
class PdfEngineOutput:
    data: bytes
    filename: str
    mime_type: str
    page_count: int
    warnings: list[str] = field(default_factory=list)
    metadata: dict[str, Any] = field(default_factory=dict)


def inspect_pdf(pdf_bytes: bytes, password: str = "") -> dict[str, Any]:
    is_encrypted = False
    try:
        pdf = pikepdf.open(io.BytesIO(pdf_bytes), password=password)
        is_encrypted = bool(pdf.is_encrypted)
    except pikepdf.PasswordError:
        return {
            "encrypted": True,
            "unlocked": False,
            "page_count": 0,
            "metadata": {},
            "attachments": [],
            "has_signatures": False,
            "has_forms": False,
            "bookmarks": [],
            "warnings": ["PDF requires a valid password to inspect contents."],
        }

    with pdf:
        info = {}
        if pdf.docinfo:
            for k, v in pdf.docinfo.items():
                info[str(k).lstrip("/")] = str(v)

        attachments: list[dict[str, Any]] = []
        for name, spec in pdf.attachments.items():
            ext = extract_extension(name)
            attachments.append(
                {
                    "name": sanitize_filename(name),
                    "extension": ext,
                    "potentially_executable": ext in EXECUTABLE_EXTENSIONS,
                }
            )

        has_forms = "/AcroForm" in pdf.Root
        has_signatures = False
        if has_forms:
            acro = pdf.Root.get("/AcroForm")
            if acro and "/SigFlags" in acro:
                has_signatures = True
        for page in pdf.pages:
            annots = page.get("/Annots")
            if annots:
                for annot in annots:
                    if str(annot.get("/FT", "")) == "/Sig" or str(annot.get("/Subtype", "")) == "/Widget" and "/V" in annot and str(annot["/V"].get("/Type", "")) == "/Sig":
                        has_signatures = True

        bookmarks: list[dict[str, Any]] = []
        try:
            with pdf.open_outline() as outline:
                for item in outline.root:
                    bookmarks.append({"title": item.title})
        except Exception:
            pass

        pages_meta = []
        for idx, page in enumerate(pdf.pages):
            mb = page.MediaBox
            width = float(mb[2]) - float(mb[0])
            height = float(mb[3]) - float(mb[1])
            pages_meta.append(
                {
                    "page": idx + 1,
                    "width_pt": round(width, 2),
                    "height_pt": round(height, 2),
                    "rotation": int(page.get("/Rotate", 0)),
                }
            )

        return {
            "encrypted": is_encrypted,
            "unlocked": True,
            "page_count": len(pdf.pages),
            "pdf_version": str(pdf.pdf_version),
            "metadata": info,
            "attachments": attachments,
            "has_signatures": has_signatures,
            "has_forms": has_forms,
            "bookmarks": bookmarks,
            "pages": pages_meta,
            "warnings": (
                ["Document contains digital signature fields. Editing will invalidate existing signatures."]
                if has_signatures
                else []
            ),
        }


def merge_pdfs_server(
    files: list[tuple[str, bytes]],
    preserve_bookmarks: bool = True,
) -> PdfEngineOutput:
    if not files:
        raise ValueError("Provide at least one PDF file to merge.")
    out_pdf = pikepdf.Pdf.new()
    warnings: list[str] = []
    outline_entries: list[tuple[str, int]] = []

    for filename, payload in files:
        start_idx = len(out_pdf.pages)
        with pikepdf.open(io.BytesIO(payload)) as src:
            out_pdf.pages.extend(src.pages)
            if preserve_bookmarks:
                outline_entries.append((sanitize_filename(filename), start_idx))

    if preserve_bookmarks and outline_entries:
        with out_pdf.open_outline() as outline:
            for title, page_idx in outline_entries:
                outline.root.append(pikepdf.OutlineItem(title, page_idx))

    buf = io.BytesIO()
    out_pdf.save(buf)
    return PdfEngineOutput(
        data=buf.getvalue(),
        filename="crownprism-merged.pdf",
        mime_type="application/pdf",
        page_count=len(out_pdf.pages),
        warnings=warnings,
    )


def split_pdf_server(
    pdf_bytes: bytes,
    filename: str,
    mode: str = "ranges",
    expression: str = "1",
    every_n: int = 1,
    max_size_kb: int = 500,
) -> PdfEngineOutput:
    with pikepdf.open(io.BytesIO(pdf_bytes)) as src:
        total = len(src.pages)
        groups: list[tuple[str, list[int]]] = []

        if mode == "ranges":
            raw_parts = [p.strip() for p in expression.split(";") if p.strip()]
            if not raw_parts:
                raw_parts = ["1"]
            for idx, part in enumerate(raw_parts):
                pages = parse_page_expression(part, total)
                label = "extract" if len(raw_parts) == 1 else f"part_{idx + 1}"
                groups.append((label, pages))
        elif mode == "every_n":
            step = max(1, every_n)
            for start in range(1, total + 1, step):
                end = min(total, start + step - 1)
                groups.append((f"pages_{start}-{end}", list(range(start, end + 1))))
        elif mode == "each_page":
            for p in range(1, total + 1):
                groups.append((f"page_{p}", [p]))
        elif mode == "odd":
            groups.append(("odd", list(range(1, total + 1, 2))))
        elif mode == "even":
            evens = list(range(2, total + 1, 2))
            if not evens:
                raise ValueError("PDF has no even-numbered pages.")
            groups.append(("even", evens))
        elif mode == "bookmarks":
            starts: list[tuple[str, int]] = []
            with src.open_outline() as outline:
                for item in outline.root:
                    dest = item.destination
                    if dest is not None:
                        try:
                            page_idx = src.pages.index(dest[0]) + 1
                            starts.append((sanitize_filename(item.title or f"section_{page_idx}"), page_idx))
                        except Exception:
                            pass
            if not starts:
                raise ValueError("No top-level bookmarks found in this PDF.")
            starts.sort(key=lambda x: x[1])
            for idx, (title, start_p) in enumerate(starts):
                end_p = starts[idx + 1][1] - 1 if idx + 1 < len(starts) else total
                if end_p >= start_p:
                    groups.append((title, list(range(start_p, end_p + 1))))
        elif mode == "max_size":
            limit = max(30, max_size_kb) * 1024
            current: list[int] = []
            part_idx = 1
            for p in range(1, total + 1):
                candidate = current + [p]
                probe = pikepdf.Pdf.new()
                for n in candidate:
                    probe.pages.append(src.pages[n - 1])
                probe_buf = io.BytesIO()
                probe.save(probe_buf)
                if len(probe_buf.getvalue()) > limit and current:
                    groups.append((f"part_{part_idx}", current))
                    part_idx += 1
                    current = [p]
                else:
                    current = candidate
            if current:
                groups.append((f"part_{part_idx}", current))
        else:
            raise ValueError(f"Unsupported split mode '{mode}'.")

        stem = sanitize_filename(filename).rsplit(".", 1)[0]
        if len(groups) == 1:
            label, pages = groups[0]
            out_pdf = pikepdf.Pdf.new()
            for n in pages:
                out_pdf.pages.append(src.pages[n - 1])
            out_buf = io.BytesIO()
            out_pdf.save(out_buf)
            return PdfEngineOutput(
                data=out_buf.getvalue(),
                filename=f"{stem}_{label}.pdf",
                mime_type="application/pdf",
                page_count=len(out_pdf.pages),
            )

        zip_buf = io.BytesIO()
        with zipfile.ZipFile(zip_buf, "w", compression=zipfile.ZIP_DEFLATED) as zf:
            for label, pages in groups:
                part_pdf = pikepdf.Pdf.new()
                for n in pages:
                    part_pdf.pages.append(src.pages[n - 1])
                pbuf = io.BytesIO()
                part_pdf.save(pbuf)
                zf.writestr(f"{stem}_{label}.pdf", pbuf.getvalue())
        return PdfEngineOutput(
            data=zip_buf.getvalue(),
            filename=f"{stem}_split.zip",
            mime_type="application/zip",
            page_count=total,
            metadata={"part_count": len(groups)},
        )


def protect_pdf_server(
    pdf_bytes: bytes,
    filename: str,
    user_password: str,
    owner_password: str = "",
    allow_print: bool = True,
    allow_copy: bool = False,
    allow_modify: bool = False,
) -> PdfEngineOutput:
    if not user_password:
        raise ValueError("A non-empty open password is required to protect the PDF.")
    effective_owner = owner_password if owner_password else user_password
    stem = sanitize_filename(filename).rsplit(".", 1)[0]

    with pikepdf.open(io.BytesIO(pdf_bytes)) as pdf:
        perms = pikepdf.Permissions(
            accessibility=True,
            extract=allow_copy,
            modify_annotation=allow_modify,
            modify_assembly=allow_modify,
            modify_form=allow_modify,
            modify_other=allow_modify,
            print_lowres=allow_print,
            print_highres=allow_print,
        )
        encryption = pikepdf.Encryption(
            user=user_password,
            owner=effective_owner,
            R=6,
            aes=True,
            metadata=True,
            allow=perms,
        )
        out_buf = io.BytesIO()
        pdf.save(out_buf, encryption=encryption)
        page_count = len(pdf.pages)

    return PdfEngineOutput(
        data=out_buf.getvalue(),
        filename=f"{stem}_protected.pdf",
        mime_type="application/pdf",
        page_count=page_count,
        metadata={"encryption": "AES-256 (R=6)"},
    )


def unlock_pdf_server(
    pdf_bytes: bytes,
    filename: str,
    password: str,
    new_password: str = "",
) -> PdfEngineOutput:
    if not password:
        raise ValueError("Provide the authorized PDF password to open this encrypted document.")
    stem = sanitize_filename(filename).rsplit(".", 1)[0]

    try:
        pdf = pikepdf.open(io.BytesIO(pdf_bytes), password=password)
    except pikepdf.PasswordError as exc:
        raise PermissionError("Incorrect PDF password. Authorized credentials are required.") from exc

    with pdf:
        out_buf = io.BytesIO()
        if new_password:
            pdf.save(
                out_buf,
                encryption=pikepdf.Encryption(user=new_password, owner=new_password, R=6, aes=True),
            )
            suffix = "reprotected"
        else:
            pdf.save(out_buf)
            suffix = "unlocked"
        page_count = len(pdf.pages)

    return PdfEngineOutput(
        data=out_buf.getvalue(),
        filename=f"{stem}_{suffix}.pdf",
        mime_type="application/pdf",
        page_count=page_count,
        metadata={"unlocked": not bool(new_password)},
    )


def clean_pdf_metadata_server(
    pdf_bytes: bytes,
    filename: str,
    remove_annotations: bool = False,
    flatten_forms: bool = False,
) -> PdfEngineOutput:
    stem = sanitize_filename(filename).rsplit(".", 1)[0]
    warnings: list[str] = []
    inspection = inspect_pdf(pdf_bytes)
    if inspection.get("has_signatures"):
        warnings.append("This document contained digital signatures; modifying it invalidates those signatures.")

    with pikepdf.open(io.BytesIO(pdf_bytes)) as pdf:
        for key in list(pdf.docinfo.keys()):
            del pdf.docinfo[key]
        if "/Metadata" in pdf.Root:
            del pdf.Root["/Metadata"]
        if remove_annotations:
            for page in pdf.pages:
                if "/Annots" in page:
                    del page["/Annots"]
        if flatten_forms:
            pdf.flatten_annotations(mode="all")
            if "/AcroForm" in pdf.Root:
                del pdf.Root["/AcroForm"]
        pdf.remove_unreferenced_resources()
        out_buf = io.BytesIO()
        pdf.save(out_buf, object_stream_mode=pikepdf.ObjectStreamMode.generate)
        page_count = len(pdf.pages)

    return PdfEngineOutput(
        data=out_buf.getvalue(),
        filename=f"{stem}_cleaned.pdf",
        mime_type="application/pdf",
        page_count=page_count,
        warnings=warnings,
    )


def repair_or_pdfa_server(
    pdf_bytes: bytes,
    filename: str,
    operation: str = "repair",
) -> PdfEngineOutput:
    stem = sanitize_filename(filename).rsplit(".", 1)[0]
    with pikepdf.open(io.BytesIO(pdf_bytes)) as pdf:
        qpdf_warnings = [str(w) for w in pdf.get_warnings()]
        if operation == "pdfa":
            with pdf.open_metadata(set_pikepdf_as_editor=False) as meta:
                meta["pdfaid:part"] = "2"
                meta["pdfaid:conformance"] = "B"
                meta["dc:title"] = stem
        pdf.remove_unreferenced_resources()
        out_buf = io.BytesIO()
        pdf.save(
            out_buf,
            linearize=True,
            object_stream_mode=pikepdf.ObjectStreamMode.generate,
            recompress_flate=True,
        )
        page_count = len(pdf.pages)

    return PdfEngineOutput(
        data=out_buf.getvalue(),
        filename=f"{stem}_{'pdfa' if operation == 'pdfa' else 'repaired'}.pdf",
        mime_type="application/pdf",
        page_count=page_count,
        warnings=qpdf_warnings,
        metadata={
            "operation": operation,
            "qpdf_check_issues": len(qpdf_warnings),
            "linearized": True,
        },
    )


def redact_pdf_permanently(
    pdf_bytes: bytes,
    filename: str,
    terms: list[str] | None = None,
    boxes: list[dict[str, float]] | None = None,
    case_sensitive: bool = False,
) -> PdfEngineOutput:
    clean_terms = [t.strip() for t in (terms or []) if t.strip()]
    manual_boxes = boxes or []
    if not clean_terms and not manual_boxes:
        raise ValueError("Provide at least one sensitive term or redaction region.")

    stem = sanitize_filename(filename).rsplit(".", 1)[0]
    page_boxes: dict[int, list[tuple[float, float, float, float]]] = {}
    matched_count = 0

    with pdfplumber.open(io.BytesIO(pdf_bytes)) as plumber_pdf:
        total_pages = len(plumber_pdf.pages)
        for page_idx, ppage in enumerate(plumber_pdf.pages):
            words = ppage.extract_words(keep_blank_chars=False, use_text_flow=True) or []
            for word in words:
                text = word.get("text", "")
                for term in clean_terms:
                    hit = (term in text) if case_sensitive else (term.lower() in text.lower())
                    if hit:
                        page_boxes.setdefault(page_idx, []).append(
                            (
                                float(word["x0"]) - 2.0,
                                float(word["top"]) - 2.0,
                                float(word["x1"]) + 2.0,
                                float(word["bottom"]) + 2.0,
                            )
                        )
                        matched_count += 1
            if clean_terms:
                chars = ppage.chars or []
                full_str = "".join(c.get("text", "") for c in chars)
                haystack = full_str if case_sensitive else full_str.lower()
                for term in clean_terms:
                    needle = term if case_sensitive else term.lower()
                    start = 0
                    while True:
                        pos = haystack.find(needle, start)
                        if pos == -1:
                            break
                        span_chars = chars[pos : pos + len(needle)]
                        if span_chars:
                            x0 = min(float(c["x0"]) for c in span_chars) - 2.0
                            top = min(float(c["top"]) for c in span_chars) - 2.0
                            x1 = max(float(c["x1"]) for c in span_chars) + 2.0
                            bottom = max(float(c["bottom"]) for c in span_chars) + 2.0
                            page_boxes.setdefault(page_idx, []).append((x0, top, x1, bottom))
                            matched_count += 1
                        start = pos + len(needle)

    for box in manual_boxes:
        pidx = int(box.get("page_index", 0))
        if 0 <= pidx < total_pages:
            x = float(box["x"])
            y = float(box["y"])
            w = float(box["width"])
            h = float(box["height"])
            page_boxes.setdefault(pidx, []).append((x, y, x + w, y + h))
            matched_count += 1

    src_doc = pdfium.PdfDocument(pdf_bytes)
    out_pdf = pikepdf.Pdf.new()
    src_pike = pikepdf.open(io.BytesIO(pdf_bytes))

    try:
        for page_idx in range(len(src_pike.pages)):
            if page_idx not in page_boxes:
                out_pdf.pages.append(src_pike.pages[page_idx])
                continue

            src_page = src_doc[page_idx]
            page_w_pt, page_h_pt = src_page.get_size()
            dpi_scale = 200.0 / 72.0
            pil_img = src_page.render(scale=dpi_scale).to_pil().convert("RGB")
            draw = ImageDraw.Draw(pil_img)
            for (x0, top, x1, bottom) in page_boxes[page_idx]:
                draw.rectangle(
                    [
                        max(0, int(x0 * dpi_scale)),
                        max(0, int(top * dpi_scale)),
                        min(pil_img.width, int(x1 * dpi_scale)),
                        min(pil_img.height, int(bottom * dpi_scale)),
                    ],
                    fill=(0, 0, 0),
                )

            img_buf = io.BytesIO()
            pil_img.save(img_buf, format="PNG")
            img_buf.seek(0)

            redacted_page_buf = io.BytesIO()
            c = rl_canvas.Canvas(redacted_page_buf, pagesize=(page_w_pt, page_h_pt))
            from reportlab.lib.utils import ImageReader
            c.drawImage(ImageReader(img_buf), 0, 0, width=page_w_pt, height=page_h_pt)
            c.showPage()
            c.save()

            with pikepdf.open(io.BytesIO(redacted_page_buf.getvalue())) as temp_pdf:
                out_pdf.pages.append(temp_pdf.pages[0])
    finally:
        src_doc.close()
        src_pike.close()

    for key in list(out_pdf.docinfo.keys()):
        del out_pdf.docinfo[key]
    out_buf = io.BytesIO()
    out_pdf.save(out_buf, object_stream_mode=pikepdf.ObjectStreamMode.generate)
    final_bytes = out_buf.getvalue()

    verified_clean = True
    if clean_terms:
        with pdfplumber.open(io.BytesIO(final_bytes)) as verify_pdf:
            extracted_all = "\n".join((p.extract_text() or "") for p in verify_pdf.pages)
            haystack = extracted_all if case_sensitive else extracted_all.lower()
            raw_latin = final_bytes.decode("latin1", errors="ignore")
            raw_check = raw_latin if case_sensitive else raw_latin.lower()
            for term in clean_terms:
                needle = term if case_sensitive else term.lower()
                if needle in haystack or needle in raw_check:
                    verified_clean = False
                    break

    if not verified_clean:
        raise RuntimeError("Redaction verification failed: sensitive string remained recoverable.")

    return PdfEngineOutput(
        data=final_bytes,
        filename=f"{stem}_redacted.pdf",
        mime_type="application/pdf",
        page_count=len(out_pdf.pages),
        warnings=[
            "Redacted pages were permanently scrubbed and re-encoded without underlying text streams so redacted content cannot be recovered."
        ],
        metadata={
            "redacted_regions": matched_count,
            "redacted_pages": sorted(p + 1 for p in page_boxes.keys()),
            "verified_unrecoverable": verified_clean,
        },
    )


def _hex_to_rgb_unit(hex_color: str) -> tuple[float, float, float]:
    clean = hex_color.lstrip("#")
    if len(clean) == 3:
        clean = "".join(c * 2 for c in clean)
    try:
        val = int(clean, 16)
        return ((val >> 16) & 255) / 255.0, ((val >> 8) & 255) / 255.0, (val & 255) / 255.0
    except ValueError:
        return (0.09, 0.08, 0.15)


def _select_rl_font(family: str, bold: bool, italic: bool) -> str:
    fam = family.lower()
    if fam == "times":
        if bold and italic:
            return "Times-BoldItalic"
        if bold:
            return "Times-Bold"
        if italic:
            return "Times-Italic"
        return "Times-Roman"
    if fam == "courier":
        if bold and italic:
            return "Courier-BoldOblique"
        if bold:
            return "Courier-Bold"
        if italic:
            return "Courier-Oblique"
        return "Courier"
    if bold and italic:
        return "Helvetica-BoldOblique"
    if bold:
        return "Helvetica-Bold"
    if italic:
        return "Helvetica-Oblique"
    return "Helvetica"


def edit_pdf_text_server(
    pdf_bytes: bytes,
    filename: str,
    edits: list[dict[str, Any]],
) -> PdfEngineOutput:
    if not edits:
        raise ValueError("Provide at least one text edit.")
    stem = sanitize_filename(filename).rsplit(".", 1)[0]
    edits_by_page: dict[int, list[dict[str, Any]]] = {}
    for item in edits:
        pidx = int(item.get("pageIndex", item.get("page_index", 0)))
        edits_by_page.setdefault(pidx, []).append(item)

    with pikepdf.open(io.BytesIO(pdf_bytes)) as pdf:
        for page_idx, page_edits in edits_by_page.items():
            if page_idx < 0 or page_idx >= len(pdf.pages):
                continue
            page = pdf.pages[page_idx]
            mb = page.MediaBox
            page_w = float(mb[2]) - float(mb[0])
            page_h = float(mb[3]) - float(mb[1])

            targets_to_strip = [str(e.get("originalText", "")).strip() for e in page_edits if str(e.get("originalText", "")).strip()]
            if targets_to_strip:
                try:
                    instructions = list(pikepdf.parse_content_stream(page))
                    new_instructions = []
                    for operands, operator in instructions:
                        op_str = str(operator)
                        if op_str == "Tj" and operands:
                            raw_txt = str(operands[0])
                            if any(t in raw_txt or raw_txt.strip() in t for t in targets_to_strip if len(raw_txt.strip()) >= 2):
                                new_instructions.append(([pikepdf.String("")], operator))
                                continue
                        elif op_str == "TJ" and operands and isinstance(operands[0], pikepdf.Array):
                            joined = "".join(str(x) for x in operands[0] if isinstance(x, pikepdf.String))
                            if any(t in joined or joined.strip() in t for t in targets_to_strip if len(joined.strip()) >= 2):
                                new_instructions.append((pikepdf.Array([pikepdf.String("")]), operator))
                                continue
                        new_instructions.append((operands, operator))
                    page.Contents = pdf.make_stream(pikepdf.unparse_content_stream(new_instructions))
                except Exception:
                    pass

            overlay_buf = io.BytesIO()
            c = rl_canvas.Canvas(overlay_buf, pagesize=(page_w, page_h))
            for ed in page_edits:
                x = float(ed.get("x", 0.0))
                y_top = float(ed.get("y", 0.0))
                w = float(ed.get("width", 100.0))
                h = float(ed.get("height", 16.0))
                font_size = max(6.0, float(ed.get("fontSize", 12.0)))
                new_text = str(ed.get("newText", ""))
                bg_r, bg_g, bg_b = _hex_to_rgb_unit(str(ed.get("bgColor", "#FFFFFF")))
                tx_r, tx_g, tx_b = _hex_to_rgb_unit(str(ed.get("color", "#171526")))
                font_name = _select_rl_font(
                    str(ed.get("fontFamily", "helvetica")),
                    bool(ed.get("bold", False)),
                    bool(ed.get("italic", False)),
                )
                pad = 2.0
                rect_y = max(0.0, page_h - (y_top + h) - pad)
                c.setFillColorRGB(bg_r, bg_g, bg_b)
                c.rect(max(0.0, x - pad), rect_y, w + pad * 2.0, h + pad * 2.0, stroke=0, fill=1)

                if new_text:
                    c.setFillColorRGB(tx_r, tx_g, tx_b)
                    c.setFont(font_name, font_size)
                    baseline_y = max(2.0, page_h - y_top - font_size * 0.88)
                    safe_txt = new_text.encode("latin-1", "replace").decode("latin-1")
                    c.drawString(x, baseline_y, safe_txt)
                    if bool(ed.get("underline", False)):
                        tw = c.stringWidth(safe_txt, font_name, font_size)
                        c.setStrokeColorRGB(tx_r, tx_g, tx_b)
                        c.setLineWidth(0.9)
                        c.line(x, baseline_y - 2.0, x + tw, baseline_y - 2.0)
            c.showPage()
            c.save()

            with pikepdf.open(io.BytesIO(overlay_buf.getvalue())) as ov_pdf:
                page.add_overlay(ov_pdf.pages[0])

        out_buf = io.BytesIO()
        pdf.save(out_buf, object_stream_mode=pikepdf.ObjectStreamMode.generate)
        page_count = len(pdf.pages)

    return PdfEngineOutput(
        data=out_buf.getvalue(),
        filename=f"{stem}_text_edited.pdf",
        mime_type="application/pdf",
        page_count=page_count,
        metadata={"edited_blocks": len(edits)},
    )


def compare_pdfs_server(pdf_a_bytes: bytes, pdf_b_bytes: bytes) -> dict[str, Any]:
    with pdfplumber.open(io.BytesIO(pdf_a_bytes)) as pa, pdfplumber.open(io.BytesIO(pdf_b_bytes)) as pb:
        texts_a = [(p.extract_text() or "") for p in pa.pages]
        texts_b = [(p.extract_text() or "") for p in pb.pages]

    doc_a = pdfium.PdfDocument(pdf_a_bytes)
    doc_b = pdfium.PdfDocument(pdf_b_bytes)
    max_pages = max(len(texts_a), len(texts_b))
    page_diffs: list[dict[str, Any]] = []

    try:
        for i in range(max_pages):
            ta = texts_a[i] if i < len(texts_a) else ""
            tb = texts_b[i] if i < len(texts_b) else ""
            diff_lines = list(
                difflib.unified_diff(
                    ta.splitlines(),
                    tb.splitlines(),
                    fromfile=f"Original Page {i + 1}",
                    tofile=f"Revised Page {i + 1}",
                    lineterm="",
                )
            )
            visual_diff_pct = 100.0
            diff_preview_b64 = ""
            if i < len(doc_a) and i < len(doc_b):
                img_a = doc_a[i].render(scale=1.2).to_pil().convert("RGB")
                img_b = doc_b[i].render(scale=1.2).to_pil().convert("RGB")
                if img_a.size != img_b.size:
                    img_b = img_b.resize(img_a.size, Image.Resampling.LANCZOS)
                diff = ImageChops.difference(img_a, img_b)
                arr = np.asarray(diff, dtype=np.uint8)
                changed_mask = np.any(arr > 15, axis=2)
                visual_diff_pct = round(float(changed_mask.mean() * 100.0), 2)
                overlay = img_b.copy()
                overlay_arr = np.asarray(overlay, dtype=np.uint8).copy()
                overlay_arr[changed_mask] = [239, 68, 68]
                preview_buf = io.BytesIO()
                Image.fromarray(overlay_arr).save(preview_buf, format="PNG")
                diff_preview_b64 = "data:image/png;base64," + base64.b64encode(preview_buf.getvalue()).decode("ascii")

            page_diffs.append(
                {
                    "page": i + 1,
                    "text_changed": ta != tb,
                    "visual_diff_percent": visual_diff_pct,
                    "diff_lines": diff_lines[:200],
                    "diff_preview_data_url": diff_preview_b64,
                }
            )
    finally:
        doc_a.close()
        doc_b.close()

    return {
        "pages_original": len(texts_a),
        "pages_revised": len(texts_b),
        "total_changed_pages": sum(1 for p in page_diffs if p["text_changed"] or p["visual_diff_percent"] > 0.1),
        "pages": page_diffs,
    }


def extract_pdf_assets_server(
    pdf_bytes: bytes,
    filename: str,
    asset_type: str = "images",
) -> PdfEngineOutput:
    stem = sanitize_filename(filename).rsplit(".", 1)[0]
    zip_buf = io.BytesIO()
    count = 0

    if asset_type == "images":
        with pikepdf.open(io.BytesIO(pdf_bytes)) as pdf, zipfile.ZipFile(zip_buf, "w", zipfile.ZIP_DEFLATED) as zf:
            for p_idx, page in enumerate(pdf.pages):
                for img_name, raw_img in page.get_images().items():
                    try:
                        pdf_img = pikepdf.PdfImage(raw_img)
                        pil_img = pdf_img.as_pil_image()
                        img_io = io.BytesIO()
                        pil_img.save(img_io, format="PNG")
                        count += 1
                        safe_key = re.sub(r"[^a-zA-Z0-9_-]", "", str(img_name))
                        zf.writestr(f"page_{p_idx + 1}_{safe_key or count}.png", img_io.getvalue())
                    except Exception:
                        continue
        return PdfEngineOutput(
            data=zip_buf.getvalue(),
            filename=f"{stem}_images.zip",
            mime_type="application/zip",
            page_count=count,
            warnings=(["No embedded raster images found in this PDF."] if count == 0 else []),
            metadata={"extracted_count": count},
        )

    if asset_type == "tables":
        all_tables: list[dict[str, Any]] = []
        with pdfplumber.open(io.BytesIO(pdf_bytes)) as pdf, zipfile.ZipFile(zip_buf, "w", zipfile.ZIP_DEFLATED) as zf:
            for p_idx, page in enumerate(pdf.pages):
                tables = page.extract_tables() or []
                for t_idx, table in enumerate(tables):
                    count += 1
                    all_tables.append({"page": p_idx + 1, "table_index": t_idx + 1, "rows": table})
                    csv_lines = [
                        ",".join(f'"{(cell or "").replace(chr(34), chr(34) * 2)}"' for cell in row)
                        for row in table
                    ]
                    zf.writestr(f"page_{p_idx + 1}_table_{t_idx + 1}.csv", "\n".join(csv_lines).encode("utf-8"))
            zf.writestr("tables.json", json.dumps(all_tables, indent=2).encode("utf-8"))
        return PdfEngineOutput(
            data=zip_buf.getvalue(),
            filename=f"{stem}_tables.zip",
            mime_type="application/zip",
            page_count=count,
            warnings=(["No structured tables detected."] if count == 0 else []),
            metadata={"extracted_count": count},
        )

    if asset_type == "attachments":
        warnings: list[str] = []
        with pikepdf.open(io.BytesIO(pdf_bytes)) as pdf, zipfile.ZipFile(zip_buf, "w", zipfile.ZIP_DEFLATED) as zf:
            for name, filespec in pdf.attachments.items():
                safe = sanitize_filename(name)
                ext = extract_extension(safe)
                if ext in EXECUTABLE_EXTENSIONS:
                    warnings.append(f"Attachment '{safe}' has an executable extension; stored inside ZIP without executing.")
                file_obj = filespec.get_file()
                zf.writestr(safe, file_obj.read_bytes())
                count += 1
        return PdfEngineOutput(
            data=zip_buf.getvalue(),
            filename=f"{stem}_attachments.zip",
            mime_type="application/zip",
            page_count=count,
            warnings=warnings or (["No embedded attachments found."] if count == 0 else []),
            metadata={"extracted_count": count},
        )

    raise ValueError(f"Unsupported asset extraction type '{asset_type}'.")
