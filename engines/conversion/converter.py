from __future__ import annotations

import csv
import io
import re
import shutil
import subprocess
import tempfile
import zipfile
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

import markdown as md_lib
import openpyxl
import pdfplumber
import pikepdf
import pypdfium2 as pdfium
from bs4 import BeautifulSoup
from docx import Document as DocxDocument
from docx.shared import Inches, Pt
from odf import opendocument, table as odf_table, teletype, text as odf_text
from PIL import Image, ImageOps
from pptx import Presentation
from pptx.util import Inches as PptxInches, Pt as PptxPt
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4, LEGAL, LETTER
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import inch
from reportlab.platypus import Image as RlImage, PageBreak, Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle
from xml.sax.saxutils import escape

from engines.security.validation import detect_format_from_bytes, sanitize_filename, sanitize_html, sanitize_svg

try:
    import pillow_heif
    pillow_heif.register_heif_opener()
except Exception:
    pass


@dataclass
class ConversionOutput:
    data: bytes
    filename: str
    mime_type: str
    warnings: list[str] = field(default_factory=list)
    metadata: dict[str, Any] = field(default_factory=dict)


def detect_libreoffice_binary() -> str | None:
    for candidate in ("soffice", "libreoffice"):
        found = shutil.which(candidate)
        if found:
            return found
    win_default = Path(r"C:\Program Files\LibreOffice\program\soffice.exe")
    if win_default.exists():
        return str(win_default)
    return None


def _pagesize_tuple(name: str) -> tuple[float, float]:
    n = name.lower()
    if n == "letter":
        return LETTER
    if n == "legal":
        return LEGAL
    return A4


def _convert_via_libreoffice(input_bytes: bytes, filename: str, target_ext: str) -> bytes | None:
    soffice = detect_libreoffice_binary()
    if not soffice:
        return None
    with tempfile.TemporaryDirectory(prefix="cf_lo_") as tmp:
        tmp_path = Path(tmp)
        safe = sanitize_filename(filename)
        in_file = tmp_path / safe
        in_file.write_bytes(input_bytes)
        profile_dir = tmp_path / "profile"
        cmd = [
            soffice,
            "--headless",
            "--nologo",
            "--nofirststartwizard",
            f"-env:UserInstallation=file:///{profile_dir.as_posix()}",
            "--convert-to",
            target_ext,
            "--outdir",
            str(tmp_path),
            str(in_file),
        ]
        result = subprocess.run(cmd, capture_output=True, timeout=90, check=False)
        if result.returncode != 0:
            return None
        out_path = tmp_path / f"{in_file.stem}.{target_ext}"
        if out_path.exists():
            return out_path.read_bytes()
    return None


def _build_pdf_from_flowables(flowables: list[Any], paper_size: str = "a4") -> bytes:
    buf = io.BytesIO()
    doc = SimpleDocTemplate(
        buf,
        pagesize=_pagesize_tuple(paper_size),
        leftMargin=0.75 * inch,
        rightMargin=0.75 * inch,
        topMargin=0.75 * inch,
        bottomMargin=0.75 * inch,
    )
    doc.build(flowables)
    return buf.getvalue()


def _strip_rtf(rtf_text: str) -> str:
    text = re.sub(r"\\par[d]?", "\n", rtf_text)
    text = re.sub(r"\\tab", "\t", text)
    text = re.sub(r"\\'[0-9a-fA-F]{2}", "", text)
    text = re.sub(r"\\[a-zA-Z]+-?\d*\s?", "", text)
    text = text.replace("{", "").replace("}", "")
    return re.sub(r"\n{3,}", "\n\n", text).strip()


def convert_to_pdf_server(
    data: bytes,
    filename: str,
    paper_size: str = "a4",
) -> ConversionOutput:
    detected = detect_format_from_bytes(data, filename)
    stem = sanitize_filename(filename).rsplit(".", 1)[0]
    warnings: list[str] = []

    if detected == "pdf":
        return ConversionOutput(data=data, filename=f"{stem}.pdf", mime_type="application/pdf")

    if detected in ("docx", "doc", "xlsx", "xls", "pptx", "ppt", "odt", "ods", "odp", "rtf"):
        lo_bytes = _convert_via_libreoffice(data, filename, "pdf")
        if lo_bytes is not None:
            return ConversionOutput(
                data=lo_bytes,
                filename=f"{stem}.pdf",
                mime_type="application/pdf",
                metadata={"engine": "libreoffice"},
            )

    styles = getSampleStyleSheet()
    body_style = ParagraphStyle("CfBody", parent=styles["Normal"], fontSize=10.5, leading=15, spaceAfter=6)
    h1_style = ParagraphStyle("CfH1", parent=styles["Heading1"], fontSize=17, leading=22, spaceAfter=10)
    h2_style = ParagraphStyle("CfH2", parent=styles["Heading2"], fontSize=13.5, leading=18, spaceAfter=8)
    flowables: list[Any] = []

    if detected == "docx":
        doc = DocxDocument(io.BytesIO(data))
        for para in doc.paragraphs:
            txt = para.text.strip()
            if not txt:
                continue
            style_name = (para.style.name or "").lower() if para.style else ""
            if "heading 1" in style_name or "title" in style_name:
                flowables.append(Paragraph(escape(txt), h1_style))
            elif "heading" in style_name:
                flowables.append(Paragraph(escape(txt), h2_style))
            else:
                flowables.append(Paragraph(escape(txt), body_style))
        for tbl in doc.tables:
            rows_data = [[cell.text.strip() for cell in row.cells] for row in tbl.rows]
            if rows_data:
                t = Table(rows_data, repeatRows=1)
                t.setStyle(
                    TableStyle(
                        [
                            ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#F1F2F8")),
                            ("GRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#CBD5E1")),
                            ("FONTSIZE", (0, 0), (-1, -1), 9),
                            ("PADDING", (0, 0), (-1, -1), 5),
                        ]
                    )
                )
                flowables.append(Spacer(1, 6))
                flowables.append(t)
                flowables.append(Spacer(1, 8))
    elif detected == "xlsx":
        wb = openpyxl.load_workbook(io.BytesIO(data), data_only=True)
        for sheet_idx, sheet in enumerate(wb.worksheets):
            if sheet_idx > 0:
                flowables.append(PageBreak())
            flowables.append(Paragraph(escape(sheet.title), h2_style))
            rows_data: list[list[str]] = []
            for row in sheet.iter_rows(values_only=True):
                str_row = ["" if v is None else str(v)[:80] for v in row]
                if any(str_row):
                    rows_data.append(str_row[:10])
            if rows_data:
                t = Table(rows_data[:200], repeatRows=1)
                t.setStyle(
                    TableStyle(
                        [
                            ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#EDE9FE")),
                            ("GRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#CBD5E1")),
                            ("FONTSIZE", (0, 0), (-1, -1), 8.5),
                            ("PADDING", (0, 0), (-1, -1), 4),
                        ]
                    )
                )
                flowables.append(t)
    elif detected == "pptx":
        prs = Presentation(io.BytesIO(data))
        for idx, slide in enumerate(prs.slides, start=1):
            if idx > 1:
                flowables.append(PageBreak())
            flowables.append(Paragraph(f"Slide {idx}", h2_style))
            for shape in slide.shapes:
                if shape.has_text_frame:
                    for p in shape.text_frame.paragraphs:
                        txt = p.text.strip()
                        if txt:
                            flowables.append(Paragraph(escape(txt), body_style))
    elif detected in ("odt", "ods", "odp"):
        odf_doc = opendocument.load(io.BytesIO(data))
        for p in odf_doc.getElementsByType(odf_text.P):
            txt = teletype.extractText(p).strip()
            if txt:
                flowables.append(Paragraph(escape(txt), body_style))
        for tbl in odf_doc.getElementsByType(odf_table.Table):
            rows_data = []
            for tr in tbl.getElementsByType(odf_table.TableRow):
                row_vals = [teletype.extractText(tc).strip() for tc in tr.getElementsByType(odf_table.TableCell)]
                if any(row_vals):
                    rows_data.append(row_vals[:10])
            if rows_data:
                flowables.append(Table(rows_data[:100]))
    elif detected == "csv":
        decoded = data.decode("utf-8", errors="replace")
        reader = list(csv.reader(io.StringIO(decoded)))
        if reader:
            clipped = [[c[:60] for c in r[:10]] for r in reader[:300]]
            t = Table(clipped, repeatRows=1)
            t.setStyle(
                TableStyle(
                    [
                        ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#F1F2F8")),
                        ("GRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#CBD5E1")),
                        ("FONTSIZE", (0, 0), (-1, -1), 8.5),
                    ]
                )
            )
            flowables.append(t)
    elif detected in ("html", "md"):
        raw_text = data.decode("utf-8", errors="replace")
        html_str = md_lib.markdown(raw_text, extensions=["tables", "fenced_code"]) if detected == "md" else raw_text
        safe_html = sanitize_html(html_str)
        soup = BeautifulSoup(safe_html, "html.parser")
        for el in soup.find_all(["h1", "h2", "h3", "p", "li", "pre", "table"]):
            if el.name == "table":
                rows_data = [
                    [cell.get_text(strip=True)[:80] for cell in tr.find_all(["th", "td"])]
                    for tr in el.find_all("tr")
                ]
                if rows_data:
                    t = Table(rows_data, repeatRows=1)
                    t.setStyle(TableStyle([("GRID", (0, 0), (-1, -1), 0.5, colors.grey)]))
                    flowables.append(t)
                    flowables.append(Spacer(1, 6))
                continue
            txt = el.get_text(" ", strip=True)
            if not txt:
                continue
            if el.name == "h1":
                flowables.append(Paragraph(escape(txt), h1_style))
            elif el.name in ("h2", "h3"):
                flowables.append(Paragraph(escape(txt), h2_style))
            elif el.name == "li":
                flowables.append(Paragraph(f"• {escape(txt)}", body_style))
            else:
                flowables.append(Paragraph(escape(txt), body_style))
    elif detected == "epub":
        with zipfile.ZipFile(io.BytesIO(data)) as zf:
            html_entries = sorted(n for n in zf.namelist() if n.lower().endswith((".xhtml", ".html", ".htm")))
            for entry in html_entries:
                soup = BeautifulSoup(sanitize_html(zf.read(entry).decode("utf-8", errors="replace")), "html.parser")
                for tag in soup.find_all(["h1", "h2", "p"]):
                    txt = tag.get_text(" ", strip=True)
                    if txt:
                        style = h1_style if tag.name == "h1" else h2_style if tag.name == "h2" else body_style
                        flowables.append(Paragraph(escape(txt), style))
    elif detected == "rtf":
        plain = _strip_rtf(data.decode("latin1", errors="ignore"))
        for line in plain.splitlines():
            if line.strip():
                flowables.append(Paragraph(escape(line.strip()), body_style))
    elif detected in ("txt", "json"):
        text_content = data.decode("utf-8", errors="replace")
        for line in text_content.splitlines():
            flowables.append(Paragraph(escape(line) if line.strip() else "&nbsp;", body_style))
    elif detected in ("doc", "xls", "ppt"):
        warnings.append(
            f"Legacy binary .{detected} was extracted without LibreOffice; deploy with Docker LibreOffice for full visual layout fidelity."
        )
        extracted = re.findall(rb"[ -~]{4,}", data)
        for chunk in extracted[:400]:
            flowables.append(Paragraph(escape(chunk.decode("latin1")), body_style))
    elif detected == "svg":
        from svglib.svglib import svg2rlg
        safe_svg = sanitize_svg(data)
        drawing = svg2rlg(io.BytesIO(safe_svg))
        if drawing is not None:
            pw, ph = _pagesize_tuple(paper_size)
            avail_w = pw - 1.5 * inch
            avail_h = ph - 1.5 * inch
            scale = min(avail_w / max(1.0, drawing.width), avail_h / max(1.0, drawing.height), 1.0)
            drawing.scale(scale, scale)
            drawing.width *= scale
            drawing.height *= scale
            flowables.append(drawing)
    elif detected in ("jpg", "jpeg", "png", "webp", "bmp", "tiff", "gif", "avif", "heic", "heif", "psd"):
        img = ImageOps.exif_transpose(Image.open(io.BytesIO(data))).convert("RGB")
        png_io = io.BytesIO()
        img.save(png_io, format="PNG")
        png_io.seek(0)
        pw, ph = _pagesize_tuple(paper_size)
        avail_w = pw - 1.5 * inch
        avail_h = ph - 1.5 * inch
        scale = min(avail_w / img.width, avail_h / img.height)
        flowables.append(RlImage(png_io, width=img.width * scale, height=img.height * scale))
    else:
        raise ValueError(f"Unsupported conversion source format '{detected}'.")

    if not flowables:
        flowables.append(Paragraph(escape(f"Converted document: {stem}"), body_style))

    pdf_bytes = _build_pdf_from_flowables(flowables, paper_size)
    return ConversionOutput(
        data=pdf_bytes,
        filename=f"{stem}.pdf",
        mime_type="application/pdf",
        warnings=warnings,
        metadata={"engine": "crownprism-python", "source_format": detected},
    )


def convert_pdf_to_docx_server(
    pdf_bytes: bytes,
    filename: str,
    mode: str = "editable",
) -> ConversionOutput:
    stem = sanitize_filename(filename).rsplit(".", 1)[0]
    doc = DocxDocument()
    warnings: list[str] = []

    if mode == "visual":
        pdf_doc = pdfium.PdfDocument(pdf_bytes)
        try:
            for idx in range(len(pdf_doc)):
                if idx > 0:
                    doc.add_page_break()
                pil_img = pdf_doc[idx].render(scale=2.0).to_pil().convert("RGB")
                buf = io.BytesIO()
                pil_img.save(buf, format="PNG")
                buf.seek(0)
                doc.add_picture(buf, width=Inches(6.5))
        finally:
            pdf_doc.close()
        out_io = io.BytesIO()
        doc.save(out_io)
        return ConversionOutput(
            data=out_io.getvalue(),
            filename=f"{stem}.docx",
            mime_type="application/vnd.openxmlformats-officedocument.wordprocessingml.document",
            warnings=["Visual fidelity mode embeds rendered page images inside Word."],
            metadata={"mode": "visual"},
        )

    total_chars = 0
    with pdfplumber.open(io.BytesIO(pdf_bytes)) as pdf:
        for p_idx, page in enumerate(pdf.pages):
            if p_idx > 0:
                doc.add_page_break()
            tables = page.extract_tables() or []
            text = (page.extract_text(layout=False) or "").strip()
            total_chars += len(text)
            if text:
                for block in text.split("\n"):
                    line = block.strip()
                    if not line:
                        continue
                    if len(line) < 70 and line.isupper() and len(line) > 3:
                        doc.add_heading(line, level=1)
                    else:
                        p = doc.add_paragraph(line)
                        for run in p.runs:
                            run.font.size = Pt(11)
            for table in tables:
                cleaned_rows = [[(c or "").strip() for c in row] for row in table if row]
                if not cleaned_rows:
                    continue
                col_count = max(len(r) for r in cleaned_rows)
                if col_count == 0:
                    continue
                word_tbl = doc.add_table(rows=len(cleaned_rows), cols=col_count)
                word_tbl.style = "Table Grid"
                for r_i, row in enumerate(cleaned_rows):
                    for c_i in range(col_count):
                        word_tbl.cell(r_i, c_i).text = row[c_i] if c_i < len(row) else ""

    if total_chars == 0:
        warnings.append(
            "No selectable digital text was detected in this PDF. It appears to be scanned — run Crown OCR first for editable Word text."
        )

    out_io = io.BytesIO()
    doc.save(out_io)
    return ConversionOutput(
        data=out_io.getvalue(),
        filename=f"{stem}.docx",
        mime_type="application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        warnings=warnings,
        metadata={"mode": "editable", "extracted_characters": total_chars},
    )


def convert_pdf_to_excel_server(
    pdf_bytes: bytes,
    filename: str,
    output_format: str = "xlsx",
) -> ConversionOutput:
    stem = sanitize_filename(filename).rsplit(".", 1)[0]
    extracted_tables: list[tuple[str, list[list[str]]]] = []
    warnings: list[str] = []

    with pdfplumber.open(io.BytesIO(pdf_bytes)) as pdf:
        for p_idx, page in enumerate(pdf.pages, start=1):
            tables = page.extract_tables() or []
            if tables:
                for t_idx, tbl in enumerate(tables, start=1):
                    rows = [[(cell or "").strip() for cell in row] for row in tbl if row]
                    if rows:
                        extracted_tables.append((f"Page_{p_idx}_T{t_idx}", rows))
            else:
                text_lines = [line.strip() for line in (page.extract_text() or "").splitlines() if line.strip()]
                if text_lines:
                    rows = [[seg.strip() for seg in re.split(r"\s{2,}|\t", ln)] for ln in text_lines]
                    extracted_tables.append((f"Page_{p_idx}_Text", rows))

    if not extracted_tables:
        warnings.append("No tabular or selectable text data was found in this PDF.")
        extracted_tables.append(("Empty", [["No extractable tables detected"]]))

    if output_format.lower() == "csv":
        out_str = io.StringIO()
        writer = csv.writer(out_str)
        for sheet_name, rows in extracted_tables:
            writer.writerow([sheet_name])
            writer.writerows(rows)
            writer.writerow([])
        return ConversionOutput(
            data=out_str.getvalue().encode("utf-8"),
            filename=f"{stem}.csv",
            mime_type="text/csv",
            warnings=warnings,
            metadata={"tables_extracted": len(extracted_tables)},
        )

    wb = openpyxl.Workbook()
    wb.remove(wb.active)
    for title, rows in extracted_tables:
        ws = wb.create_sheet(title=title[:31])
        for row in rows:
            ws.append(row)
    out_io = io.BytesIO()
    wb.save(out_io)
    return ConversionOutput(
        data=out_io.getvalue(),
        filename=f"{stem}.xlsx",
        mime_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        warnings=warnings,
        metadata={"tables_extracted": len(extracted_tables)},
    )


def convert_pdf_to_pptx_server(
    pdf_bytes: bytes,
    filename: str,
    mode: str = "editable",
) -> ConversionOutput:
    stem = sanitize_filename(filename).rsplit(".", 1)[0]
    prs = Presentation()
    prs.slide_width = PptxInches(13.333)
    prs.slide_height = PptxInches(7.5)
    blank_layout = prs.slide_layouts[6]

    if mode == "visual":
        doc = pdfium.PdfDocument(pdf_bytes)
        try:
            for idx in range(len(doc)):
                slide = prs.slides.add_slide(blank_layout)
                img = doc[idx].render(scale=2.0).to_pil().convert("RGB")
                buf = io.BytesIO()
                img.save(buf, format="PNG")
                buf.seek(0)
                slide.shapes.add_picture(buf, PptxInches(0.5), PptxInches(0.25), height=PptxInches(7.0))
        finally:
            doc.close()
    else:
        with pdfplumber.open(io.BytesIO(pdf_bytes)) as pdf:
            for idx, page in enumerate(pdf.pages, start=1):
                slide = prs.slides.add_slide(blank_layout)
                box = slide.shapes.add_textbox(PptxInches(0.6), PptxInches(0.5), PptxInches(12.1), PptxInches(6.5))
                tf = box.text_frame
                tf.word_wrap = True
                text = (page.extract_text() or f"Slide {idx}").strip()
                lines = text.splitlines()
                tf.paragraphs[0].text = lines[0] if lines else f"Slide {idx}"
                tf.paragraphs[0].font.size = PptxPt(24)
                tf.paragraphs[0].font.bold = True
                for ln in lines[1:30]:
                    p = tf.add_paragraph()
                    p.text = ln
                    p.font.size = PptxPt(14)

    out_io = io.BytesIO()
    prs.save(out_io)
    return ConversionOutput(
        data=out_io.getvalue(),
        filename=f"{stem}.pptx",
        mime_type="application/vnd.openxmlformats-officedocument.presentationml.presentation",
        metadata={"slide_count": len(prs.slides), "mode": mode},
    )


def convert_pdf_to_images_server(
    pdf_bytes: bytes,
    filename: str,
    image_format: str = "jpg",
    dpi: int = 150,
    quality: int = 88,
    pages_expr: str = "",
) -> ConversionOutput:
    from engines.security.validation import parse_page_expression

    stem = sanitize_filename(filename).rsplit(".", 1)[0]
    doc = pdfium.PdfDocument(pdf_bytes)
    total = len(doc)
    selected = parse_page_expression(pages_expr, total) if pages_expr.strip() else list(range(1, total + 1))
    scale = max(72, min(300, dpi)) / 72.0
    fmt = image_format.lower()

    try:
        rendered: list[tuple[int, Image.Image]] = []
        for p in selected:
            pil_img = doc[p - 1].render(scale=scale).to_pil().convert("RGB")
            rendered.append((p, pil_img))
    finally:
        doc.close()

    if fmt == "tiff":
        out_buf = io.BytesIO()
        imgs = [im for _, im in rendered]
        imgs[0].save(out_buf, format="TIFF", save_all=True, append_images=imgs[1:], compression="tiff_deflate")
        return ConversionOutput(
            data=out_buf.getvalue(),
            filename=f"{stem}.tiff",
            mime_type="image/tiff",
            metadata={"page_count": len(imgs)},
        )

    pil_fmt = "PNG" if fmt == "png" else "WEBP" if fmt == "webp" else "JPEG"
    ext = "png" if fmt == "png" else "webp" if fmt == "webp" else "jpg"
    mime = "image/png" if ext == "png" else "image/webp" if ext == "webp" else "image/jpeg"

    if len(rendered) == 1:
        _, im = rendered[0]
        buf = io.BytesIO()
        im.save(buf, format=pil_fmt, quality=quality)
        return ConversionOutput(
            data=buf.getvalue(),
            filename=f"{stem}_page_001.{ext}",
            mime_type=mime,
            metadata={"page_count": 1},
        )

    zip_buf = io.BytesIO()
    with zipfile.ZipFile(zip_buf, "w", zipfile.ZIP_DEFLATED) as zf:
        for p_num, im in rendered:
            buf = io.BytesIO()
            im.save(buf, format=pil_fmt, quality=quality)
            zf.writestr(f"{stem}_page_{str(p_num).zfill(3)}.{ext}", buf.getvalue())
    return ConversionOutput(
        data=zip_buf.getvalue(),
        filename=f"{stem}_{ext}_pages.zip",
        mime_type="application/zip",
        metadata={"page_count": len(rendered)},
    )


def export_html_to_odt_server(html_content: str, title: str = "document") -> ConversionOutput:
    stem = sanitize_filename(title)
    safe = sanitize_html(html_content)
    soup = BeautifulSoup(safe, "html.parser")
    odf_doc = opendocument.OpenDocumentText()
    for el in soup.find_all(["h1", "h2", "h3", "p", "li"]):
        txt = el.get_text(" ", strip=True)
        if not txt:
            continue
        if el.name in ("h1", "h2", "h3"):
            odf_doc.text.addElement(odf_text.H(outlinelevel=int(el.name[1]), text=txt))
        else:
            odf_doc.text.addElement(odf_text.P(text=txt))
    out_buf = io.BytesIO()
    odf_doc.save(out_buf)
    return ConversionOutput(
        data=out_buf.getvalue(),
        filename=f"{stem}.odt",
        mime_type="application/vnd.oasis.opendocument.text",
    )


def convert_pdf_to_text_server(pdf_bytes: bytes, filename: str, fmt: str = "txt") -> ConversionOutput:
    stem = sanitize_filename(filename).rsplit(".", 1)[0]
    pages_text: list[str] = []
    with pdfplumber.open(io.BytesIO(pdf_bytes)) as pdf:
        for page in pdf.pages:
            pages_text.append((page.extract_text() or "").strip())

    if fmt == "md":
        content = "\n\n".join(f"## Page {i}\n\n{t}" for i, t in enumerate(pages_text, start=1))
        mime = "text/markdown"
    elif fmt == "html":
        sections = "\n".join(
            f"<section><h2>Page {i}</h2><p>{escape(t)}</p></section>" for i, t in enumerate(pages_text, start=1)
        )
        content = f"<!doctype html><html><head><meta charset='utf-8'><title>{escape(stem)}</title></head><body>{sections}</body></html>"
        mime = "text/html"
    elif fmt == "csv":
        out = io.StringIO()
        writer = csv.writer(out)
        writer.writerow(["page", "text"])
        for i, t in enumerate(pages_text, start=1):
            writer.writerow([i, t])
        content = out.getvalue()
        mime = "text/csv"
    else:
        content = "\n\n".join(f"--- Page {i} ---\n{t}" for i, t in enumerate(pages_text, start=1))
        mime = "text/plain"
        fmt = "txt"

    warnings = (
        ["No selectable text detected. Use Crown OCR for scanned PDFs."]
        if all(not t for t in pages_text)
        else []
    )
    return ConversionOutput(
        data=content.encode("utf-8"),
        filename=f"{stem}.{fmt}",
        mime_type=mime,
        warnings=warnings,
    )
