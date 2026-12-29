from __future__ import annotations

import os
import gradio as gr
import uvicorn

try:
    import spaces
    gpu_decorator = spaces.GPU(duration=30)
except Exception:
    def gpu_decorator(fn):
        return fn

os.environ.setdefault("CROWNPRISM_ENV", "production")
os.environ.setdefault("CROWNPRISM_USE_CELERY", "false")
os.environ.setdefault("CROWNPRISM_STORAGE_DIR", "/tmp/crownprism/jobs")

from apps.api.main import app as fastapi_app
from engines.conversion.converter import detect_libreoffice_binary
from engines.images.image_engine import probe_image_capabilities
from engines.ocr.ocr_engine import RAPID_OCR_AVAILABLE, detect_tesseract_capabilities


def check_engine_status() -> dict:
    return {
        "service": "crownprism-api",
        "status": "ok",
        "libreoffice_available": bool(detect_libreoffice_binary()),
        "rapidocr_available": bool(RAPID_OCR_AVAILABLE),
        "tesseract": detect_tesseract_capabilities(),
        "image_codecs": probe_image_capabilities(),
    }


@gpu_decorator
def run_diagnostics() -> dict:
    return check_engine_status()


with gr.Blocks(title="CrownPrism Processing API") as demo:
    gr.Markdown("# CrownPrism Processing API\nPrivacy-first temporary backend for **CrownPrism** (`Your files. Your rules.`).\n\n- Health: `/api/v1/health`\n- Capabilities: `/api/v1/capabilities`\n- OpenAPI Docs: `/docs`")
    status_box = gr.JSON(label="Live Engine Capabilities", value=check_engine_status())
    refresh_btn = gr.Button("Refresh Engine Status")
    refresh_btn.click(fn=run_diagnostics, outputs=status_box)

app = gr.mount_gradio_app(fastapi_app, demo, path="/")

if __name__ == "__main__":
    uvicorn.run(app, host="0.0.0.0", port=int(os.environ.get("GRADIO_SERVER_PORT", "7860")), reload=False)
