# CrownPrism Testing, Verification & Benchmarks

No feature is marked verified until real binary inputs are processed, downloaded, reopened, and validated.

## Verified Test Run Summary (Latest Run)

| Suite | Runner | Result | Scope |
|---|---|---|---|
| Zero Source Comments Audit | `node scripts/check-no-comments.mjs` | **PASS (0 violations)** | AST scan across all `.ts`, `.tsx`, `.js`, `.mjs`, `.css`, `.py` in `apps/`, `packages/`, `engines/` |
| Strict TypeScript Typecheck | `pnpm typecheck` | **PASS (8/8 projects)** | Strict mode across all 7 workspace packages and Next.js app |
| Production Web Build | `pnpm build:web` | **PASS (47/47 static routes)** | `/` First Load JS: **147 kB**; `/[slug]` First Load JS: **108 kB** (lazy per-tool engines) |
| Frontend & Package Unit Tests | `pnpm test:unit` (Vitest) | **PASS (8/8 tests)** | Magic-byte inspection, spoofed extension detection, SVG XSS sanitization, page expressions, registry, browser merge/split/booklet, Crown Docs DOCX round-trip, Crown Sheets formulas + XLSX, Crown Slides PPTX, Crown Flow multi-step & secret stripping |
| Backend Integration & Acceptance | `pytest -v` | **PASS (14/14 tests in 10.2s)** | All server API endpoints, Scenarios 1–12 & 14, RapidOCR + Searchable PDF, OpenCV GrabCut/Upscale/Scan, GIF extraction, PDF compare, repair, security rejections, anonymous token isolation & real TTL deletion |
| Live Browser E2E Suite | `.\scripts\run-e2e.ps1` (Playwright + Chrome) | **PASS (6/6 tests in 7.1s)** | Live Next.js + FastAPI: Homepage zero-login & EN/HI & Ctrl+K & mobile 390px overflow, Scenario 15 Local-Only zero-upload verification, Scenario 06 browser <= 50 KB photo compression, Scenario 13 Crown Flow execution, Scenario 11 Crown Docs DOCX+PDF download, Application Kit binary verification |

## Measured Backend Performance Benchmarks

**Benchmark Hardware**: Windows 11 · Intel64 Family 6 Model 140 Stepping 1 (11th Gen Intel Core) · Python 3.13.6 (`tests/performance/benchmark.py`)

| Operation | Input | Measured Latency |
|---|---|---|
| Merge 3 PDFs (`pikepdf`) | 3 real single-page PDFs | **1.4 ms** |
| Compress PDF (`balanced`) | PDF with table + embedded PNG | **4.5 ms** |
| DOCX → PDF (native Python engine) | Structured DOCX with heading & table | **26.3 ms** |
| Digital PDF → Editable DOCX | PDF with heading, text, table | **31.7 ms** |
| Compress 1600×1200 Photo ≤ 50 KB | 1600×1200 textured JPEG (>200 KB) | **123.1 ms** |
| Permanent PDF Redaction + Verification | PDF with sensitive string scrubbed & verified | **209.9 ms** |
| Batch Convert 100 PNGs → WebP ZIP | 100 PNG files packaged into ZIP | **1,819.6 ms** (18.2 ms/image) |

## Reproducing All Verification Suites

```bash
pnpm check:comments
pnpm typecheck
.\.venv\Scripts\python.exe tests/fixtures/generate_fixtures.py
.\.venv\Scripts\python.exe -m pytest -v
pnpm test:unit
pnpm build:web
.\scripts\run-e2e.ps1
$env:PYTHONPATH='.'; .\.venv\Scripts\python.exe tests/performance/benchmark.py
```
