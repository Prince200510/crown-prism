# CrownPrism

**Your files. Your rules.**

CrownPrism is Prince Maurya's universal, privacy-first file productivity platform combining PDF management, professional PDF editing, permanent redaction, Office document/spreadsheet/presentation workspaces (**Crown Docs**, **Crown Sheets**, **Crown Slides**), universal image conversion, advanced resizing, adaptive target-size compression, **Crown OCR** (10 Indian languages + English), **Crown Scan**, **Application Kit** (exam/government form compliance mode), and **Crown Flow** (visual workflow automation).

## Core Principles

- No registration, no login, no ads, no paywalls, no forced watermarks.
- **Device-First Processing**: Supported tools run directly inside the browser with zero network transfer.
- **Strict Local-Only Mode**: Toggleable in the header to guarantee zero file uploads and refuse server-dependent tools.
- **Anonymous Isolated Server Workers**: When native engines (QPDF/pikepdf, PDFium, OpenCV, Pillow, python-docx, openpyxl, python-pptx, LibreOffice/Tesseract) are required, files run in per-job isolated temporary directories protected by cryptographic bearer tokens, with immediate manual deletion and automatic 30-minute expiration.
- **Honest Engineering**: Real binary signature inspection (never trusting file extensions), honest progress reporting, real before/after byte measurements, and zero comments in application source code.

## Quick Start

### Option 1 — Docker Compose (Recommended Full Stack)

```bash
docker compose up --build
```

Starts `nginx` (port 80), `web` (port 3000), `api` (port 8000), `redis`, and isolated `worker-light`, `worker-office` (with LibreOffice headless), and `worker-ocr` (with Tesseract + English, Hindi, Marathi, Gujarati, Bengali, Tamil, Telugu, Kannada, Malayalam, Punjabi).

### Option 2 — Local Development

```bash
# Install Node workspace dependencies
pnpm install

# Create Python environment and install backend engines
python -m venv --system-site-packages .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt

# Start API + Web concurrently (Windows PowerShell)
.\scripts\dev.ps1

# Or separately
.\.venv\Scripts\python.exe -m uvicorn apps.api.main:app --port 8000 --reload
pnpm dev:web
```

- Web App: `http://localhost:3000`
- FastAPI OpenAPI Docs: `http://localhost:8000/docs`

## Documentation Index

- [ARCHITECTURE.md](./ARCHITECTURE.md) — Monorepo, execution routing, and worker queues
- [DESIGN.md](./DESIGN.md) — Crown Ecosystem design tokens, typography, and layout standards
- [FEATURES.md](./FEATURES.md) — Complete capability matrix & verified status
- [SECURITY.md](./SECURITY.md) — Threat model, file validation, redaction verification, container hardening
- [PRIVACY.md](./PRIVACY.md) — Local-only guarantee, anonymous job isolation, retention & cleanup
- [DEPLOYMENT.md](./DEPLOYMENT.md) — Docker Compose, Nginx, TLS, scaling workers
- [TESTING.md](./TESTING.md) — Unit, integration, E2E, fixtures, and benchmark methodology
- [ROADMAP.md](./ROADMAP.md) — Phased implementation plan & future milestones
- [AGENTS.md](./AGENTS.md) — Engineering conventions for AI and human contributors
- [LICENSES.md](./LICENSES.md) — Third-party open-source dependency license inventory
- [PROGRESS.md](./PROGRESS.md) — Persistent session milestone tracker
