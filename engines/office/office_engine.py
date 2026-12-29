from __future__ import annotations

import io
from typing import Any

from pptx import Presentation

from engines.conversion.converter import (
    ConversionOutput,
    convert_pdf_to_docx_server,
    convert_pdf_to_excel_server,
    convert_pdf_to_pptx_server,
    convert_to_pdf_server,
    export_html_to_odt_server,
)


def parse_pptx_to_slides_json(pptx_bytes: bytes) -> list[dict[str, Any]]:
    prs = Presentation(io.BytesIO(pptx_bytes))
    slides_out: list[dict[str, Any]] = []
    sw = float(prs.slide_width) or 1.0
    sh = float(prs.slide_height) or 1.0

    for idx, slide in enumerate(prs.slides, start=1):
        items: list[dict[str, Any]] = []
        for s_idx, shape in enumerate(slide.shapes):
            if not shape.has_text_frame:
                continue
            txt = "\n".join(p.text for p in shape.text_frame.paragraphs).strip()
            if not txt:
                continue
            x_pct = round(max(0.0, min(90.0, (float(shape.left) / sw) * 100.0)), 2)
            y_pct = round(max(0.0, min(90.0, (float(shape.top) / sh) * 100.0)), 2)
            w_pct = round(max(10.0, min(95.0, (float(shape.width) / sw) * 100.0)), 2)
            h_pct = round(max(8.0, min(80.0, (float(shape.height) / sh) * 100.0)), 2)
            items.append(
                {
                    "id": f"imp-{idx}-{s_idx}",
                    "type": "text",
                    "x": x_pct,
                    "y": y_pct,
                    "w": w_pct,
                    "h": h_pct,
                    "text": txt,
                    "fontSize": 20 if s_idx == 0 else 15,
                    "bold": s_idx == 0,
                    "color": "#171526",
                }
            )
        slides_out.append(
            {
                "id": f"slide-import-{idx}",
                "title": f"Slide {idx}",
                "background": "#FFFFFF",
                "items": items,
            }
        )
    return slides_out


__all__ = [
    "ConversionOutput",
    "convert_to_pdf_server",
    "convert_pdf_to_docx_server",
    "convert_pdf_to_excel_server",
    "convert_pdf_to_pptx_server",
    "export_html_to_odt_server",
    "parse_pptx_to_slides_json",
]
