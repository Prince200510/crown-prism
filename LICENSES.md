# CrownPrism Third-Party Dependency License Inventory

Every core runtime dependency was reviewed for open-source license compatibility. No proprietary or paid API dependencies are required.

## Frontend & Workspace Packages (Node.js / Browser)

| Package | License | Role |
|---|---|---|
| `next`, `react`, `react-dom` | MIT | Web framework & UI runtime |
| `typescript`, `zod`, `zustand`, `@tanstack/react-query` | Apache-2.0 / MIT | Strict typing, validation, state |
| `tailwindcss`, `@radix-ui/*`, `lucide-react`, `motion` | MIT / ISC | Styling, accessible primitives, crisp vector icons |
| `pdf-lib` | MIT | Browser-side PDF creation, merge, split, edit, forms |
| `pdfjs-dist` | Apache-2.0 | Browser-side PDF rendering, thumbnails, text extraction |
| `jszip` | MIT / GPLv3 dual (used under MIT) | Client-side ZIP packaging |
| `docx`, `exceljs`, `pptxgenjs`, `mammoth` | MIT / BSD-2-Clause | Client-side Office DOCX/XLSX/PPTX processing |
| `@tiptap/*` | MIT | Crown Docs rich text & table editor |
| `tesseract.js` | Apache-2.0 | Client-side WASM multilingual OCR |
| `qrcode` | MIT | QR code generation for PDF editor |
| `vitest`, `@playwright/test` | MIT / Apache-2.0 | Automated unit and E2E testing |

## Backend & Processing Engines (Python / Containers)

| Package | License | Role |
|---|---|---|
| `fastapi`, `uvicorn`, `pydantic`, `pydantic-settings` | MIT / BSD | Typed HTTP API & OpenAPI contracts |
| `pikepdf` (bundles QPDF) | MPL-2.0 / Apache-2.0 | PDF structure, AES-256 encryption, repair, optimization |
| `pypdf`, `pdfplumber`, `pdfminer.six` | BSD-3-Clause / MIT | PDF text/table extraction & redaction verification |
| `pypdfium2` (bundles PDFium) | Apache-2.0 / BSD-3-Clause | Fast native PDF page rendering |
| `reportlab`, `xhtml2pdf`, `svglib` | BSD / Apache-2.0 / LGPL-3.0 | Native PDF synthesis & SVG rendering |
| `python-docx`, `openpyxl`, `python-pptx`, `odfpy` | MIT / Apache-2.0 | Office document generation and parsing |
| `Pillow`, `pillow-heif`, `opencv-python-headless`, `numpy` | MIT-CMU / Apache-2.0 / BSD-3-Clause | Image codecs, resampling, computer vision, scanner |
| `rapidocr-onnxruntime`, `onnxruntime` | Apache-2.0 / MIT | ONNX OCR recognition |
| `bleach`, `beautifulsoup4`, `defusedxml`, `lxml`, `markdown` | Apache-2.0 / MIT / BSD | Safe HTML/XML/SVG sanitization and parsing |
| `cryptography` | Apache-2.0 / BSD | Cryptographic primitives |
| `celery`, `redis` | BSD-3-Clause / MIT | Distributed worker queues |
| LibreOffice headless (Docker worker only) | MPL-2.0 | Optional high-fidelity Office-to-PDF conversion |
| Tesseract OCR (Docker worker only) | Apache-2.0 | Optional native multilingual OCR |
