from __future__ import annotations

import io
import json
import re
import zipfile
from dataclasses import dataclass, field
from pathlib import Path

import bleach
from defusedxml import ElementTree as DefusedET
from PIL import Image

Image.MAX_IMAGE_PIXELS = 100_000_000

FORMAT_MIME_MAP: dict[str, str] = {
    "pdf": "application/pdf",
    "docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    "doc": "application/msword",
    "xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "xls": "application/vnd.ms-excel",
    "pptx": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    "ppt": "application/vnd.ms-powerpoint",
    "odt": "application/vnd.oasis.opendocument.text",
    "ods": "application/vnd.oasis.opendocument.spreadsheet",
    "odp": "application/vnd.oasis.opendocument.presentation",
    "txt": "text/plain",
    "rtf": "application/rtf",
    "csv": "text/csv",
    "json": "application/json",
    "html": "text/html",
    "md": "text/markdown",
    "epub": "application/epub+zip",
    "jpg": "image/jpeg",
    "jpeg": "image/jpeg",
    "png": "image/png",
    "webp": "image/webp",
    "avif": "image/avif",
    "heic": "image/heic",
    "heif": "image/heif",
    "bmp": "image/bmp",
    "tiff": "image/tiff",
    "gif": "image/gif",
    "svg": "image/svg+xml",
    "ico": "image/x-icon",
    "jfif": "image/jpeg",
    "psd": "image/vnd.adobe.photoshop",
    "zip": "application/zip",
    "unknown": "application/octet-stream",
}

EXTENSION_MAP: dict[str, str] = {
    "pdf": "pdf",
    "docx": "docx",
    "doc": "doc",
    "xlsx": "xlsx",
    "xls": "xls",
    "pptx": "pptx",
    "ppt": "ppt",
    "odt": "odt",
    "ods": "ods",
    "odp": "odp",
    "txt": "txt",
    "rtf": "rtf",
    "csv": "csv",
    "json": "json",
    "html": "html",
    "htm": "html",
    "md": "md",
    "markdown": "md",
    "epub": "epub",
    "jpg": "jpg",
    "jpeg": "jpg",
    "jfif": "jpg",
    "png": "png",
    "webp": "webp",
    "avif": "avif",
    "heic": "heic",
    "heif": "heif",
    "bmp": "bmp",
    "tif": "tiff",
    "tiff": "tiff",
    "gif": "gif",
    "svg": "svg",
    "ico": "ico",
    "psd": "psd",
    "zip": "zip",
}

EXECUTABLE_EXTENSIONS: set[str] = {
    "exe", "bat", "cmd", "sh", "ps1", "vbs", "js", "msi", "dll", "scr", "com", "jar"
}


@dataclass
class ValidationReport:
    filename: str
    sanitized_name: str
    size: int
    detected_format: str
    declared_extension: str
    extension_mismatch: bool
    mime_type: str
    is_empty: bool
    warnings: list[str] = field(default_factory=list)


def sanitize_filename(raw_name: str) -> str:
    base = Path(raw_name.replace("\\", "/")).name
    cleaned = re.sub(r"[^a-zA-Z0-9._\-\s()]", "_", base).strip()
    cleaned = re.sub(r"\.\.+", ".", cleaned)
    cleaned = re.sub(r"\s+", " ", cleaned)[:180]
    return cleaned or "crownprism-file"


def safe_join(base_dir: Path, filename: str) -> Path:
    resolved_base = base_dir.resolve()
    target = (resolved_base / sanitize_filename(filename)).resolve()
    if resolved_base not in target.parents and target != resolved_base:
        raise ValueError("Invalid target file path.")
    return target


def extract_extension(filename: str) -> str:
    if "." not in filename:
        return ""
    return filename.rsplit(".", 1)[-1].lower()


def validate_zip_archive_safety(
    data: bytes,
    max_ratio: int = 25,
    max_files: int = 500,
    max_total_uncompressed: int = 250 * 1024 * 1024,
) -> None:
    try:
        with zipfile.ZipFile(io.BytesIO(data)) as zf:
            infos = zf.infolist()
            if len(infos) > max_files:
                raise ValueError(f"Archive exceeds maximum allowed entry count ({max_files}).")
            total_uncompressed = 0
            total_compressed = max(1, len(data))
            for info in infos:
                if ".." in info.filename or info.filename.startswith(("/", "\\")):
                    raise ValueError("Archive contains unsafe path traversal entries.")
                total_uncompressed += info.file_size
                if total_uncompressed > max_total_uncompressed:
                    raise ValueError("Archive exceeds maximum safe uncompressed memory limit.")
            if total_uncompressed / total_compressed > max_ratio and total_uncompressed > 10 * 1024 * 1024:
                raise ValueError("Archive rejected due to suspicious decompression bomb ratio.")
    except zipfile.BadZipFile as exc:
        raise ValueError("Corrupted ZIP container.") from exc


def _detect_zip_subtype(data: bytes) -> str:
    validate_zip_archive_safety(data)
    with zipfile.ZipFile(io.BytesIO(data)) as zf:
        names = set(zf.namelist())
        if "mimetype" in names:
            mt = zf.read("mimetype").decode("utf-8", errors="ignore").strip()
            if mt == "application/epub+zip":
                return "epub"
            if mt == "application/vnd.oasis.opendocument.text":
                return "odt"
            if mt == "application/vnd.oasis.opendocument.spreadsheet":
                return "ods"
            if mt == "application/vnd.oasis.opendocument.presentation":
                return "odp"
        if any(n.startswith("word/") for n in names):
            return "docx"
        if any(n.startswith("xl/") for n in names):
            return "xlsx"
        if any(n.startswith("ppt/") for n in names):
            return "pptx"
    return "zip"


def detect_format_from_bytes(data: bytes, filename: str = "") -> str:
    if not data:
        return "unknown"
    declared_ext = extract_extension(filename)

    if b"%PDF-" in data[:1024]:
        return "pdf"
    if data.startswith(b"\x89PNG\r\n\x1a\n"):
        return "png"
    if data.startswith(b"\xff\xd8\xff"):
        return "jpg"
    if data.startswith((b"GIF87a", b"GIF89a")):
        return "gif"
    if len(data) >= 12 and data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "webp"
    if data.startswith(b"BM"):
        return "bmp"
    if data.startswith((b"II*\x00", b"MM\x00*")):
        return "tiff"
    if data.startswith(b"\x00\x00\x01\x00"):
        return "ico"
    if data.startswith(b"8BPS"):
        return "psd"

    if len(data) >= 16 and data[4:8] == b"ftyp":
        brands = data[8:64].decode("latin1", errors="ignore").lower()
        if "avif" in brands or "avis" in brands:
            return "avif"
        if "heic" in brands or "heix" in brands or "hevc" in brands:
            return "heic"
        if "mif1" in brands or "msf1" in brands or "heif" in brands:
            return "heif"

    if data.startswith((b"PK\x03\x04", b"PK\x05\x06")):
        return _detect_zip_subtype(data)

    if data.startswith(b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1"):
        if declared_ext == "xls":
            return "xls"
        if declared_ext == "ppt":
            return "ppt"
        return "doc"

    sample = data[:4096]
    if b"\x00" not in sample:
        text = sample.decode("utf-8", errors="ignore").lstrip()
        lower = text.lower()
        if lower.startswith("{\\rtf"):
            return "rtf"
        if "<svg" in lower and (lower.startswith("<svg") or lower.startswith("<?xml") or "http://www.w3.org/2000/svg" in lower):
            return "svg"
        if lower.startswith("<!doctype html") or lower.startswith("<html") or ("<body" in lower and "</html>" in lower):
            return "html"
        if declared_ext == "csv":
            return "csv"
        if declared_ext in ("md", "markdown"):
            return "md"
        if declared_ext in ("html", "htm"):
            return "html"
        if text.startswith(("{", "[")):
            try:
                json.loads(data.decode("utf-8"))
                return "json"
            except Exception:
                return "txt"
        return "txt"

    return "unknown"


def validate_uploaded_bytes(
    data: bytes,
    filename: str,
    allowed_formats: set[str] | None = None,
    max_bytes: int = 104_857_600,
) -> ValidationReport:
    sanitized = sanitize_filename(filename)
    declared_ext = extract_extension(filename)
    size = len(data)
    if size == 0:
        raise ValueError("Uploaded file is empty (0 bytes).")
    if size > max_bytes:
        raise ValueError(f"File exceeds maximum allowed size of {max_bytes // (1024 * 1024)} MB.")

    detected = detect_format_from_bytes(data, filename)
    if detected == "unknown":
        raise ValueError("Unsupported or unrecognized binary file signature.")

    expected = EXTENSION_MAP.get(declared_ext)
    mismatch = bool(declared_ext and expected and expected != detected)
    warnings: list[str] = []
    if mismatch:
        warnings.append(
            f"Declared extension '.{declared_ext}' did not match binary signature ({detected.upper()}). Processed using verified signature."
        )

    if allowed_formats is not None and detected not in allowed_formats:
        allowed_str = ", ".join(sorted(f.upper() for f in allowed_formats))
        raise ValueError(f"File signature detected as {detected.upper()}, which is not accepted here. Accepted formats: {allowed_str}.")

    return ValidationReport(
        filename=filename,
        sanitized_name=sanitized,
        size=size,
        detected_format=detected,
        declared_extension=declared_ext,
        extension_mismatch=mismatch,
        mime_type=FORMAT_MIME_MAP.get(detected, "application/octet-stream"),
        is_empty=False,
        warnings=warnings,
    )


def sanitize_html(raw_html: str) -> str:
    allowed_tags = [
        "html", "head", "body", "title", "meta", "style",
        "h1", "h2", "h3", "h4", "h5", "h6", "p", "br", "hr",
        "strong", "b", "em", "i", "u", "s", "sub", "sup", "blockquote", "pre", "code",
        "ul", "ol", "li", "table", "thead", "tbody", "tr", "th", "td", "div", "span", "a",
    ]
    allowed_attrs = {
        "a": ["href", "title"],
        "td": ["colspan", "rowspan"],
        "th": ["colspan", "rowspan"],
        "*": ["class"],
    }
    cleaned = bleach.clean(
        raw_html,
        tags=allowed_tags,
        attributes=allowed_attrs,
        protocols=["http", "https", "mailto"],
        strip=True,
    )
    cleaned = re.sub(r"@import\s+[^;]+;", "", cleaned, flags=re.IGNORECASE)
    cleaned = re.sub(r"url\s*\([^)]*\)", "", cleaned, flags=re.IGNORECASE)
    return cleaned


def sanitize_svg(svg_bytes: bytes) -> bytes:
    raw = svg_bytes.decode("utf-8", errors="replace")
    raw = re.sub(r"<!DOCTYPE[\s\S]*?>", "", raw, flags=re.IGNORECASE)
    raw = re.sub(r"<!ENTITY[\s\S]*?>", "", raw, flags=re.IGNORECASE)
    root = DefusedET.fromstring(raw.encode("utf-8"))
    for elem in list(root.iter()):
        tag = elem.tag.split("}")[-1].lower()
        if tag in ("script", "foreignobject", "iframe", "object", "embed"):
            elem.clear()
            continue
        for attr in list(elem.attrib.keys()):
            val = elem.attrib.get(attr, "")
            if attr.lower().startswith("on") or "javascript:" in val.lower():
                del elem.attrib[attr]
    return DefusedET.tostring(root, encoding="utf-8")


def parse_page_expression(expression: str, total_pages: int) -> list[int]:
    cleaned = expression.strip()
    if not cleaned:
        raise ValueError("Page expression cannot be empty.")
    pages: list[int] = []
    for token in [t.strip() for t in cleaned.split(",") if t.strip()]:
        if "-" in token:
            parts = [p.strip() for p in token.split("-")]
            if len(parts) != 2 or not parts[0].isdigit() or not parts[1].isdigit():
                raise ValueError(f"Invalid page range '{token}'.")
            start, end = int(parts[0]), int(parts[1])
            if start < 1 or end < 1 or start > total_pages or end > total_pages:
                raise ValueError(f"Page range '{token}' is outside document range 1-{total_pages}.")
            step = 1 if start <= end else -1
            pages.extend(range(start, end + step, step))
        else:
            if not token.isdigit():
                raise ValueError(f"Invalid page token '{token}'.")
            page_num = int(token)
            if page_num < 1 or page_num > total_pages:
                raise ValueError(f"Page {page_num} is outside 1-{total_pages}.")
            pages.append(page_num)
    return pages
