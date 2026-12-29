from __future__ import annotations

import io
import shutil
import subprocess
import tempfile
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

import numpy as np
import pikepdf
import pypdfium2 as pdfium
from PIL import Image, ImageOps
from reportlab.lib.utils import ImageReader
from reportlab.pdfgen import canvas as rl_canvas

from engines.security.validation import detect_format_from_bytes, sanitize_filename

RAPID_OCR_ENGINE: Any = None
RAPID_OCR_AVAILABLE = False
try:
    from rapidocr_onnxruntime import RapidOCR
    RAPID_OCR_AVAILABLE = True
except Exception:
    RAPID_OCR_AVAILABLE = False


@dataclass
class OcrLineBox:
    text: str
    confidence: float
    bbox: list[list[float]]


@dataclass
class OcrPageResult:
    page: int
    text: str
    confidence: float
    width: int
    height: int
    lines: list[OcrLineBox] = field(default_factory=list)


def detect_tesseract_capabilities() -> tuple[bool, list[str]]:
    binary = shutil.which("tesseract")
    if not binary:
        return False, []
    try:
        proc = subprocess.run([binary, "--list-langs"], capture_output=True, text=True, timeout=10, check=False)
        langs = [line.strip() for line in proc.stdout.splitlines()[1:] if line.strip()]
        return True, langs
    except Exception:
        return True, ["eng"]


def _get_rapid_ocr() -> Any:
    global RAPID_OCR_ENGINE
    if RAPID_OCR_ENGINE is None and RAPID_OCR_AVAILABLE:
        RAPID_OCR_ENGINE = RapidOCR()
    return RAPID_OCR_ENGINE


def _ocr_single_pil_image(pil_img: Image.Image, language: str = "eng") -> OcrPageResult:
    rgb = pil_img.convert("RGB")
    w, h = rgb.size
    tess_available, tess_langs = detect_tesseract_capabilities()

    if tess_available and any(part in tess_langs for part in language.split("+")):
        with tempfile.TemporaryDirectory(prefix="cf_ocr_") as tmp:
            in_path = Path(tmp) / "page.png"
            rgb.save(in_path, format="PNG")
            proc = subprocess.run(
                ["tesseract", str(in_path), "stdout", "-l", language, "--psm", "3"],
                capture_output=True,
                text=True,
                timeout=60,
                check=False,
            )
            if proc.returncode == 0:
                text = proc.stdout.strip()
                lines = [
                    OcrLineBox(text=ln, confidence=0.88, bbox=[[0, i * 24], [w, i * 24], [w, (i + 1) * 24], [0, (i + 1) * 24]])
                    for i, ln in enumerate(text.splitlines())
                    if ln.strip()
                ]
                return OcrPageResult(page=1, text=text, confidence=88.0, width=w, height=h, lines=lines)

    engine = _get_rapid_ocr()
    if engine is not None:
        result, _ = engine(np.asarray(rgb))
        lines: list[OcrLineBox] = []
        confs: list[float] = []
        if result:
            for item in result:
                box, txt, score = item[0], str(item[1]), float(item[2])
                lines.append(OcrLineBox(text=txt, confidence=round(score * 100.0, 1), bbox=box))
                confs.append(score * 100.0)
        full_text = "\n".join(line.text for line in lines)
        avg_conf = round(sum(confs) / len(confs), 1) if confs else 0.0
        return OcrPageResult(page=1, text=full_text, confidence=avg_conf, width=w, height=h, lines=lines)

    raise RuntimeError("No server OCR engine is available. Use Browser OCR (Tesseract.js) on your device.")


def run_ocr_server(data: bytes, filename: str, language: str = "eng") -> dict[str, Any]:
    detected = detect_format_from_bytes(data, filename)
    pages: list[OcrPageResult] = []

    if detected == "pdf":
        doc = pdfium.PdfDocument(data)
        try:
            for idx in range(min(len(doc), 50)):
                pil_img = doc[idx].render(scale=2.0).to_pil().convert("RGB")
                res = _ocr_single_pil_image(pil_img, language)
                res.page = idx + 1
                pages.append(res)
        finally:
            doc.close()
    else:
        pil_img = ImageOps.exif_transpose(Image.open(io.BytesIO(data))).convert("RGB")
        pages.append(_ocr_single_pil_image(pil_img, language))

    combined_text = "\n\n".join(p.text for p in pages if p.text)
    avg_conf = round(sum(p.confidence for p in pages) / max(1, len(pages)), 1)
    return {
        "language": language,
        "page_count": len(pages),
        "average_confidence": avg_conf,
        "text": combined_text,
        "pages": [
            {
                "page": p.page,
                "text": p.text,
                "confidence": p.confidence,
                "line_count": len(p.lines),
            }
            for p in pages
        ],
    }


def create_searchable_pdf_server(data: bytes, filename: str, language: str = "eng") -> tuple[bytes, str, dict[str, Any]]:
    detected = detect_format_from_bytes(data, filename)
    stem = sanitize_filename(filename).rsplit(".", 1)[0]
    images: list[Image.Image] = []

    if detected == "pdf":
        doc = pdfium.PdfDocument(data)
        try:
            for idx in range(min(len(doc), 50)):
                images.append(doc[idx].render(scale=2.0).to_pil().convert("RGB"))
        finally:
            doc.close()
    else:
        images.append(ImageOps.exif_transpose(Image.open(io.BytesIO(data))).convert("RGB"))

    out_pdf = pikepdf.Pdf.new()
    total_lines = 0
    confs: list[float] = []

    for img in images:
        ocr_page = _ocr_single_pil_image(img, language)
        confs.append(ocr_page.confidence)
        total_lines += len(ocr_page.lines)

        page_w_pt = img.width * 72.0 / 144.0
        page_h_pt = img.height * 72.0 / 144.0
        img_buf = io.BytesIO()
        img.save(img_buf, format="JPEG", quality=88)
        img_buf.seek(0)

        page_buf = io.BytesIO()
        c = rl_canvas.Canvas(page_buf, pagesize=(page_w_pt, page_h_pt))
        c.drawImage(ImageReader(img_buf), 0, 0, width=page_w_pt, height=page_h_pt)

        scale_x = page_w_pt / max(1, img.width)
        scale_y = page_h_pt / max(1, img.height)
        for line in ocr_page.lines:
            if not line.text or not line.bbox:
                continue
            x0 = float(line.bbox[0][0]) * scale_x
            y_bottom_img = float(line.bbox[2][1]) * scale_y
            y_top_img = float(line.bbox[0][1]) * scale_y
            font_sz = max(6.0, min(32.0, abs(y_bottom_img - y_top_img) * 0.85))
            tx = c.beginText(x0, max(2.0, page_h_pt - y_bottom_img))
            tx.setTextRenderMode(3)
            tx.setFont("Helvetica", font_sz)
            safe_ascii = line.text.encode("latin-1", "ignore").decode("latin-1")
            if safe_ascii:
                tx.textLine(safe_ascii)
                c.drawText(tx)
        c.showPage()
        c.save()

        with pikepdf.open(io.BytesIO(page_buf.getvalue())) as pg_pdf:
            out_pdf.pages.append(pg_pdf.pages[0])

    final_buf = io.BytesIO()
    out_pdf.save(final_buf)
    meta = {
        "page_count": len(images),
        "recognized_lines": total_lines,
        "average_confidence": round(sum(confs) / max(1, len(confs)), 1),
    }
    return final_buf.getvalue(), f"{stem}_searchable.pdf", meta
