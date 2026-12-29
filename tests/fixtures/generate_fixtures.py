from __future__ import annotations

import io
import math
from pathlib import Path

import numpy as np
import openpyxl
import pikepdf
from docx import Document as DocxDocument
from PIL import Image, ImageDraw
from pptx import Presentation
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.utils import ImageReader
from reportlab.pdfgen import canvas as rl_canvas
from reportlab.platypus import Paragraph, SimpleDocTemplate, Table, TableStyle
from reportlab.lib.styles import getSampleStyleSheet

DATA_DIR = Path(__file__).parent / "data"


def _make_text_pdf(lines_per_page: list[list[str]]) -> bytes:
    buf = io.BytesIO()
    c = rl_canvas.Canvas(buf, pagesize=A4)
    for page_lines in lines_per_page:
        c.setFont("Helvetica-Bold", 16)
        y = 760
        for line in page_lines:
            c.drawString(72, y, line)
            y -= 28
        c.showPage()
    c.save()
    return buf.getvalue()


def generate_all_fixtures() -> Path:
    DATA_DIR.mkdir(parents=True, exist_ok=True)

    (DATA_DIR / "doc_a.pdf").write_bytes(_make_text_pdf([["PAGE-ALPHA-1", "First source PDF for merge test."]]))
    (DATA_DIR / "doc_b.pdf").write_bytes(_make_text_pdf([["PAGE-BETA-2", "Second source PDF for merge test."]]))
    (DATA_DIR / "doc_c.pdf").write_bytes(_make_text_pdf([["PAGE-GAMMA-3", "Third source PDF for merge test."]]))
    (DATA_DIR / "revised.pdf").write_bytes(_make_text_pdf([["PAGE-ALPHA-1-REVISED", "Updated clause for comparison test."]]))

    (DATA_DIR / "multi_5page.pdf").write_bytes(
        _make_text_pdf([[f"PAGE-{i}", f"Content of page number {i}"] for i in range(1, 6)])
    )

    sensitive_pdf = _make_text_pdf(
        [
            [
                "PUBLIC-HEADER-OK",
                "Employee ID: SECRET-SSN-999-88-7777",
                "This line remains public."
            ]
        ]
    )
    (DATA_DIR / "sensitive.pdf").write_bytes(sensitive_pdf)

    with pikepdf.open(io.BytesIO(sensitive_pdf)) as pdf:
        out = io.BytesIO()
        pdf.save(
            out,
            encryption=pikepdf.Encryption(
                user="crownprism-test-pass",
                owner="crownprism-owner-pass",
                R=6,
                aes=True,
            ),
        )
        (DATA_DIR / "protected.pdf").write_bytes(out.getvalue())

    embed_img = Image.new("RGB", (240, 160), (124, 58, 237))
    draw_e = ImageDraw.Draw(embed_img)
    draw_e.rectangle([20, 20, 220, 140], fill=(245, 243, 255))
    draw_e.ellipse([80, 40, 160, 120], fill=(16, 185, 129))
    embed_buf = io.BytesIO()
    embed_img.save(embed_buf, format="PNG")
    embed_buf.seek(0)

    tbl_buf = io.BytesIO()
    doc = SimpleDocTemplate(tbl_buf, pagesize=A4)
    styles = getSampleStyleSheet()
    from reportlab.platypus import Image as RlImage
    t = Table([["Item", "Qty", "Price"], ["Widget A", "10", "250"], ["Widget B", "4", "180"]])
    t.setStyle(TableStyle([("GRID", (0, 0), (-1, -1), 1, colors.black)]))
    doc.build(
        [
            Paragraph("CROWNPRISM DIGITAL REPORT", styles["Heading1"]),
            Paragraph("Structured data table and embedded figure for extraction tests.", styles["Normal"]),
            t,
            RlImage(embed_buf, width=180, height=120),
        ]
    )
    (DATA_DIR / "tables_and_image.pdf").write_bytes(tbl_buf.getvalue())

    scan_img = Image.new("RGB", (900, 400), (255, 255, 255))
    sd = ImageDraw.Draw(scan_img)
    sd.rectangle([30, 30, 870, 370], outline=(30, 30, 30), width=4)
    sd.text((80, 120), "CROWNPRISM OCR VERIFICATION 2026", fill=(0, 0, 0))
    sd.text((80, 200), "INVOICE TOTAL 5200 INR", fill=(0, 0, 0))
    scan_img_buf = io.BytesIO()
    scan_img.save(scan_img_buf, format="PNG")
    (DATA_DIR / "ocr_sample.png").write_bytes(scan_img_buf.getvalue())

    scan_img_buf.seek(0)
    scan_pdf_buf = io.BytesIO()
    sc = rl_canvas.Canvas(scan_pdf_buf, pagesize=(600, 300))
    sc.drawImage(ImageReader(scan_img_buf), 0, 0, width=600, height=300)
    sc.showPage()
    sc.save()
    (DATA_DIR / "scanned.pdf").write_bytes(scan_pdf_buf.getvalue())

    damaged_src = bytearray(_make_text_pdf([["RECOVERABLE-PDF-PAGE"]]))
    damaged_src.extend(b"\n%trailing-garbage-bytes")
    (DATA_DIR / "damaged_recoverable.pdf").write_bytes(bytes(damaged_src))

    docx_doc = DocxDocument()
    docx_doc.add_heading("CrownPrism Sample Word Document", level=1)
    docx_doc.add_paragraph("Verified DOCX conversion paragraph with structured content.")
    wt = docx_doc.add_table(rows=2, cols=2)
    wt.cell(0, 0).text = "Field"
    wt.cell(0, 1).text = "Value"
    wt.cell(1, 0).text = "Status"
    wt.cell(1, 1).text = "Active"
    docx_io = io.BytesIO()
    docx_doc.save(docx_io)
    (DATA_DIR / "sample.docx").write_bytes(docx_io.getvalue())

    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = "Sales"
    ws.append(["Product", "Units", "Revenue"])
    ws.append(["Alpha", 12, 1200])
    ws.append(["Beta", 8, 960])
    xlsx_io = io.BytesIO()
    wb.save(xlsx_io)
    (DATA_DIR / "sample.xlsx").write_bytes(xlsx_io.getvalue())

    prs = Presentation()
    s1 = prs.slides.add_slide(prs.slide_layouts[5])
    s1.shapes.title.text = "CrownPrism Slide One"
    pptx_io = io.BytesIO()
    prs.save(pptx_io)
    (DATA_DIR / "sample.pptx").write_bytes(pptx_io.getvalue())

    (DATA_DIR / "sample.html").write_text(
        "<!doctype html><html><body><h1>CrownPrism HTML</h1><script>alert('xss')</script><p>Clean body text.</p></body></html>",
        encoding="utf-8",
    )
    (DATA_DIR / "sample.md").write_text("# CrownPrism Markdown\n\n- Item One\n- Item Two\n", encoding="utf-8")
    (DATA_DIR / "sample.csv").write_text("Name,Score\nAlice,95\nBob,88\n", encoding="utf-8")
    (DATA_DIR / "sample.txt").write_text("CrownPrism plain text fixture line 1.\nLine 2.\n", encoding="utf-8")
    (DATA_DIR / "sample.rtf").write_text(r"{\rtf1\ansi{\b CrownPrism RTF Fixture}\par Line two.}", encoding="utf-8")
    (DATA_DIR / "sample.svg").write_text(
        '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100"><script>alert(1)</script><rect width="200" height="100" fill="#7C3AED"/></svg>',
        encoding="utf-8",
    )

    rng = np.random.default_rng(42)
    h, w = 1200, 1600
    yy, xx = np.mgrid[0:h, 0:w]
    r_ch = ((np.sin(xx / 18.0) * 60 + 130) + rng.integers(-25, 25, (h, w))).clip(0, 255).astype(np.uint8)
    g_ch = ((np.cos(yy / 22.0) * 60 + 120) + rng.integers(-25, 25, (h, w))).clip(0, 255).astype(np.uint8)
    b_ch = (((xx + yy) % 255) * 0.5 + rng.integers(0, 80, (h, w))).clip(0, 255).astype(np.uint8)
    photo = Image.fromarray(np.dstack([r_ch, g_ch, b_ch]), mode="RGB")
    photo_io = io.BytesIO()
    photo.save(photo_io, format="JPEG", quality=96)
    (DATA_DIR / "photo_large.jpg").write_bytes(photo_io.getvalue())

    rgba = Image.new("RGBA", (400, 300), (0, 0, 0, 0))
    td = ImageDraw.Draw(rgba)
    td.ellipse([100, 50, 300, 250], fill=(124, 58, 237, 255))
    png_io = io.BytesIO()
    rgba.save(png_io, format="PNG")
    png_bytes = png_io.getvalue()
    (DATA_DIR / "transparent.png").write_bytes(png_bytes)

    frames = []
    for idx, color in enumerate([(124, 58, 237), (16, 185, 129), (249, 115, 22)]):
        fr = Image.new("RGB", (120, 120), color)
        ImageDraw.Draw(fr).rectangle([20 + idx * 15, 20, 60 + idx * 15, 100], fill=(255, 255, 255))
        frames.append(fr)
    gif_io = io.BytesIO()
    frames[0].save(gif_io, format="GIF", save_all=True, append_images=frames[1:], duration=150, loop=0)
    (DATA_DIR / "animated.gif").write_bytes(gif_io.getvalue())

    (DATA_DIR / "fake_pdf_actually_png.pdf").write_bytes(png_bytes)
    (DATA_DIR / "empty.pdf").write_bytes(b"")
    (DATA_DIR / "unknown.bin").write_bytes(bytes([0x00, 0x01, 0x02, 0xFE, 0xDC, 0xBA, 0x98, 0x76] * 16))

    return DATA_DIR


if __name__ == "__main__":
    out_dir = generate_all_fixtures()
    print(f"Generated {len(list(out_dir.iterdir()))} binary fixtures in {out_dir}")
