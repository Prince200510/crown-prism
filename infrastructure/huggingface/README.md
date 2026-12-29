---
title: CrownPrism API
emoji: 👑
colorFrom: purple
colorTo: indigo
sdk: gradio
sdk_version: 5.12.0
python_version: 3.12
app_file: app.py
app_port: 7860
pinned: false
---

# CrownPrism Processing API

Privacy-first, anonymous, temporary-storage FastAPI backend for **CrownPrism** (`Your files. Your rules.`).

## Required Space Variables & Secrets

- **Secret** `CROWNPRISM_SIGNING_SECRET`: Random 64-character hex string
- **Variable** `CROWNPRISM_WEB_ORIGIN`: Your live Vercel URL (e.g. `https://crown-prism.vercel.app`)
- **Variable** `CROWNPRISM_ALLOW_ORIGIN_REGEX` (optional): `https://.*\.vercel\.app` for preview deployments

Health endpoint: `GET /api/v1/health`
