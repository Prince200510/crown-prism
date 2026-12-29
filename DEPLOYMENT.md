# CrownPrism Deployment Guide

## Option 1 (Free $0/month — Recommended): Vercel + Hugging Face Spaces

This split gives you an always-on global CDN frontend on **Vercel Hobby (Free)** and a **2 vCPU / 16 GB RAM** Python processing backend (including LibreOffice headless, OpenCV, RapidOCR, Tesseract, Pillow, and pikepdf) on **Hugging Face Spaces (Free Docker)**.

### 1. Deploy Backend (`apps/api`) to Hugging Face Spaces (Free 16 GB RAM)

1. Create a new Space at `https://huggingface.co/new-space`:
   - **Space name**: `crownprism-api`
   - **SDK**: `Gradio` → **Blank** *(Free — mounts our FastAPI backend cleanly via `gr.mount_gradio_app` on port `7860`)*
   - **Hardware**: `CPU basic · 2 vCPU · 16 GB` (Free)
2. In Space **Settings → Variables and secrets**, configure:
   - **Secret** `CROWNPRISM_SIGNING_SECRET` — generate with:
     ```bash
     node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
     ```
   - **Variable** `CROWNPRISM_WEB_ORIGIN` — your Vercel domain (e.g. `https://crown-prism.vercel.app`, comma-separated if you also attach a custom domain)
   - **Variable** `CROWNPRISM_ALLOW_ORIGIN_REGEX` (optional) — `https://.*\.vercel\.app` to allow Vercel preview URLs
3. Push the pre-configured Hugging Face Gradio+FastAPI bundle (`infrastructure/huggingface/app.py` + `packages.txt` + `requirements.txt` + `README.md` + `apps/api` + `engines`) with one command:
   ```powershell
   .\scripts\deploy-hf-space.ps1 -SpaceRepoUrl "https://huggingface.co/spaces/<your-username>/crownprism-api"
   ```
4. Once built, verify health at:
   `https://<your-username>-crownprism-api.hf.space/api/v1/health`

### 2. Deploy Frontend (`apps/web`) to Vercel (Free Hobby)

1. Push this repository to GitHub.
2. Open **Vercel → Add New Project** and import your GitHub repository.
3. Configure project settings (`apps/web/vercel.json` is already included):
   - **Framework Preset**: `Next.js`
   - **Root Directory**: `apps/web`
   - **Install Command**: `pnpm install`
   - **Build Command**: `pnpm build`
4. Add **Environment Variables**:
   - `NEXT_PUBLIC_API_BASE_URL` = `https://<your-username>-crownprism-api.hf.space` (no trailing slash)
   - `NEXT_PUBLIC_SITE_URL` = `https://<your-project>.vercel.app`
5. Click **Deploy**, then confirm `CROWNPRISM_WEB_ORIGIN` on your Hugging Face Space matches your final Vercel URL.

---

## Option 2: Self-Hosted Full Stack (Docker Compose / Oracle Cloud Always Free)

Copy `.env.example` to `.env` and set a strong random `CROWNPRISM_SIGNING_SECRET` (at least 32 random bytes):

```bash
cp .env.example .env
docker compose up -d --build
```

Key variables:

- `CROWNPRISM_WEB_ORIGIN`: Comma-separated allowed CORS origins (e.g. `https://crownprism.yourdomain.com`)
- `CROWNPRISM_ALLOW_ORIGIN_REGEX`: Optional regex for preview domains
- `NEXT_PUBLIC_API_BASE_URL`: Public URL reaching the FastAPI API (or same-origin `/api` behind Nginx)
- `NEXT_PUBLIC_SITE_URL`: Canonical URL used in sitemap, robots, and Open Graph metadata
- `CROWNPRISM_JOB_TTL_SECONDS`: Inactivity expiration (default `1800` = 30 minutes)
- `CROWNPRISM_JOB_MAX_RETENTION_SECONDS`: Hard upper retention cap (default `7200` = 2 hours)
- `CROWNPRISM_MAX_UPLOAD_BYTES`: Max file upload size (default `104857600` = 100 MB)

Services started by `docker-compose.yml`:

- `nginx` (`:80`) — reverse proxy with rate limiting, streaming upload passthrough, and security headers
- `web` (`:3000`) — standalone Next.js production server (non-root)
- `api` (`:8000`) — Uvicorn FastAPI server with background TTL janitor (non-root)
- `redis` — internal Celery broker (no disk persistence)
- `worker-light`, `worker-office`, `worker-ocr` — isolated Celery workers on `worker_internal` (no internet egress), preloaded with LibreOffice headless and Tesseract + 10 Indian/English language packs

## Horizontal Scaling

```bash
docker compose up -d --scale worker-light=3 --scale worker-office=2 --scale worker-ocr=2
```
