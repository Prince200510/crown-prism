#!/usr/bin/env bash
set -euo pipefail
python3 -m uvicorn apps.api.main:app --host 0.0.0.0 --port 8000 --reload &
API_PID=$!
trap 'kill $API_PID 2>/dev/null || true' EXIT
pnpm --filter @crownprism/web dev
