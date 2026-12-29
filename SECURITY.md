# CrownPrism Security Engineering

Every uploaded file is treated as hostile, untrusted input.

## Input Validation & Parser Defenses

1. **Binary Signature Verification**: Both frontend (`packages/file-validation`) and backend (`engines/security/validation.py`) inspect magic headers (`%PDF-`, PNG, JPEG, WebP, GIF, BMP, TIFF, ICO, PSD, ISO BMFF `ftyp` for HEIC/AVIF, ZIP container inspection for DOCX/XLSX/PPTX/ODF/EPUB, OLE2 headers, UTF-8 text checks). Extensions are never trusted; mismatches trigger explicit user warnings and route by real signature.
2. **Resource & Bomb Limits**:
   - Maximum upload size enforced (`CROWNPRISM_MAX_UPLOAD_BYTES`, default 100 MB).
   - Maximum decoded image pixel ceiling (`PIL.Image.MAX_IMAGE_PIXELS = 100_000_000`).
   - ZIP/OOXML archive expansion checks (`max_ratio=25`, `max_files=500`, `max_total_uncompressed=250 MB`) and ZIP-slip path traversal rejection (`..` / absolute paths).
   - Strict filename sanitization & canonical `Path.resolve()` containment checks (`safe_join`).
3. **Active Content Neutralization**:
   - **Macros**: VBA macros in Office documents are never executed.
   - **HTML**: Sanitized via `bleach` allowlist; `@import` and `url(...)` stripped to prevent SSRF during HTML/Markdown/EPUB-to-PDF conversion.
   - **SVG**: Parsed via `defusedxml` (blocks XXE/billion-laughs), removing `<script>`, `<foreignObject>`, `<iframe>`, `on*` event handlers, and `javascript:` URIs.
   - **PDF Attachments**: Extracted into ZIP without ever executing; executable extensions (`.exe`, `.bat`, `.ps1`, `.sh`, `.js`, etc.) are explicitly flagged.

## Cryptography & Redaction Integrity

- **PDF Encryption**: Uses `pikepdf` (QPDF C++) AES-256 (`R=6`) with metadata encryption and explicit user permissions.
- **Authorized Unlock Only**: Password guessing, dictionary attacks, and encryption bypass are never implemented. Wrong passwords immediately return HTTP 422.
- **Credential Hygiene**: Passwords remain strictly in volatile memory during the single request and are never written to logs, URLs, filenames, database tables, localStorage, or workflow JSON exports.
- **Verified Permanent Redaction**: Redacted PDF pages are visually scrubbed at 200 DPI and re-encoded without the original text content stream, then independently verified using `pdfplumber` and raw byte stream checks to assert zero recoverable instances of redacted terms.

## HTTP & Infrastructure Hardening

- Security headers on both Next.js and FastAPI/Nginx (`X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY/SAMEORIGIN`, `Referrer-Policy: no-referrer`, `Cache-Control: no-store` on API).
- Sliding-window per-IP rate limiting in FastAPI and Nginx `limit_req`.
- Non-root container users (`crownprism`) across Web, API, and Worker Dockerfiles.
- Celery worker containers operate on an `internal: true` Docker network with no outbound internet egress.
