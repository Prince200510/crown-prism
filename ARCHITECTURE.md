# CrownPrism System Architecture

## Monorepo Layout

```text
crownprism/
  apps/
    web/                 Next.js 15 App Router frontend (strict TypeScript, Tailwind v4)
    api/                 FastAPI HTTP API with Pydantic v2 contracts and anonymous job store
    worker/              Celery worker definitions split into light, office, and ocr queues
  packages/
    shared-types/        Canonical TypeScript types & Zod schemas (Workflow, Tool, Kit, Job)
    file-validation/     Magic-byte binary signature inspection, sanitizer, page expression parser
    tool-registry/       Single source of truth generating routes, directory, search, sitemap, workflows
    design-system/       Crown Ecosystem tokens, category palette, English + Hindi i18n dictionary
    ui/                  Reusable accessible components (Logo, ProcessingBadge, HonestProgressBar, ComparisonSlider)
    browser-processing/  Client-side engines (pdf-lib, pdfjs-dist, Canvas, docx, exceljs, pptxgenjs, tesseract.js, jszip)
    workflow-engine/     Crown Flow pipeline validator, JSON serializer, and batch executor
  engines/
    security/            Magic-byte validation, decompression-bomb guards, HTML/SVG sanitizer, AnonymousJobStore
    pdf/                 pikepdf (QPDF), pdfplumber, pypdfium2, ReportLab (merge, split, encrypt/decrypt, redaction, compare, extract, repair/PDF-A)
    compression/         Adaptive bounded target-size compressor for images and PDFs
    images/              Dynamic Pillow + pillow-heif + OpenCV engines (convert, resize, GrabCut bg remove, upscale, face blur, GIF, scanner)
    conversion/          Multi-format document converter (LibreOffice headless + native Python fallback)
    office/              PPTX deck parser and Office engine facade
    ocr/                 Tesseract CLI + RapidOCR ONNX runtime + Searchable PDF synthesis
  infrastructure/
    docker/              Non-root multi-stage Dockerfiles for web, api, and worker
    nginx/               Reverse proxy with rate limits, streaming uploads, and security headers
    monitoring/          Prometheus scrape configuration
  tests/
    fixtures/            Real generated binary fixtures (PDFs, encrypted PDF, DOCX, XLSX, PPTX, transparent PNG, animated GIF, spoofed extension, empty, damaged)
    unit/                Vitest & Pytest unit tests
    integration/         FastAPI live endpoint & privacy/TTL/redaction verification suites
    e2e/                 Playwright end-to-end tests covering all 15 acceptance scenarios
    performance/         Throughput & latency benchmark scripts
```

## Hybrid Processing Decision Engine

Every tool declares `browserCapable`, `serverCapable`, and `defaultLocation` in `@crownprism/tool-registry`:

1. **Local-Only Mode Active**: Any operation that would send bytes to `apps/api` is hard-blocked in the UI before upload. Browser-capable tools run 100% locally with zero network requests.
2. **Hybrid / Device-First (Default)**: Operations supported natively in the browser (`merge-pdf`, `split-pdf`, `organize-pdf`, `png-to-jpg`, `jpg-to-png`, `webp-to-jpg`, `resize-image`, `crop-image`, `compress-image`, `edit-image`, `edit-pdf` overlays, `sign-pdf`, `create-document` DOCX/HTML/MD/TXT/RTF, `crown-sheets` XLSX/CSV/JSON, `crown-slides` PPTX/PDF/PNG, `ocr` via Tesseract.js, `application-kit`, `workflows`) execute directly on the user's device.
3. **Temporary Isolated Server Worker**: Operations requiring native compiled codecs, AES-256 QPDF encryption, true content-stream redaction, Office-to-PDF, PDF-to-DOCX/XLSX/PPTX, HEIC/AVIF/TIFF/PSD conversion, or OpenCV GrabCut/Haar/perspective warping transmit solely to `apps/api` under randomized anonymous job IDs and bearer tokens.

## Worker Queue Isolation

In Docker Compose deployments, Celery workers attach exclusively to the `worker_internal` Docker bridge (`internal: true`), completely disabling outbound internet access from worker containers:

- `worker-light`: Fast cleanup sweeps and lightweight tasks (1 GB RAM cap).
- `worker-office`: LibreOffice headless conversions (2 GB RAM cap, concurrency 1).
- `worker-ocr`: Tesseract / RapidOCR workloads (2 GB RAM cap, concurrency 1).
