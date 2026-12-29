from __future__ import annotations

import io
import time
import zipfile
from pathlib import Path

import openpyxl
import pdfplumber
import pikepdf
import pytest
from docx import Document as DocxDocument
from fastapi.testclient import TestClient
from PIL import Image
from pptx import Presentation

from apps.api.main import app, job_store
from tests.fixtures.generate_fixtures import DATA_DIR, generate_all_fixtures


@pytest.fixture(scope="module", autouse=True)
def ensure_fixtures() -> Path:
    return generate_all_fixtures()


@pytest.fixture(scope="module")
def client() -> TestClient:
    with TestClient(app) as tc:
        yield tc


def _download_artifact(client: TestClient, resp_json: dict) -> bytes:
    dl = client.get(
        resp_json["download_url"],
        headers={"X-Job-Token": resp_json["job_token"]},
    )
    assert dl.status_code == 200
    return dl.content


def test_health_and_dynamic_capabilities(client: TestClient) -> None:
    h = client.get("/api/v1/health")
    assert h.status_code == 200
    assert h.json()["status"] == "ok"

    caps = client.get("/api/v1/capabilities")
    assert caps.status_code == 200
    body = caps.json()
    assert "jpg" in body["supportedImageOutputs"]
    assert "png" in body["supportedImageOutputs"]
    assert "webp" in body["supportedImageOutputs"]


def test_scenario_01_merge_three_pdfs_exact_order(client: TestClient) -> None:
    files = [
        ("files", ("doc_a.pdf", (DATA_DIR / "doc_a.pdf").read_bytes(), "application/pdf")),
        ("files", ("doc_b.pdf", (DATA_DIR / "doc_b.pdf").read_bytes(), "application/pdf")),
        ("files", ("doc_c.pdf", (DATA_DIR / "doc_c.pdf").read_bytes(), "application/pdf")),
    ]
    res = client.post("/api/v1/pdf/merge", files=files)
    assert res.status_code == 200
    pdf_bytes = _download_artifact(client, res.json())

    with pdfplumber.open(io.BytesIO(pdf_bytes)) as pdf:
        assert len(pdf.pages) == 3
        assert "PAGE-ALPHA-1" in (pdf.pages[0].extract_text() or "")
        assert "PAGE-BETA-2" in (pdf.pages[1].extract_text() or "")
        assert "PAGE-GAMMA-3" in (pdf.pages[2].extract_text() or "")


def test_scenario_02_split_pdf_custom_ranges(client: TestClient) -> None:
    res = client.post(
        "/api/v1/pdf/split",
        files={"file": ("multi_5page.pdf", (DATA_DIR / "multi_5page.pdf").read_bytes(), "application/pdf")},
        data={"mode": "ranges", "expression": "1-2,4-5"},
    )
    assert res.status_code == 200
    pdf_bytes = _download_artifact(client, res.json())

    with pdfplumber.open(io.BytesIO(pdf_bytes)) as pdf:
        assert len(pdf.pages) == 4
        texts = [p.extract_text() or "" for p in pdf.pages]
        assert "PAGE-1" in texts[0]
        assert "PAGE-2" in texts[1]
        assert "PAGE-4" in texts[2]
        assert "PAGE-5" in texts[3]

    zip_res = client.post(
        "/api/v1/pdf/split",
        files={"file": ("multi_5page.pdf", (DATA_DIR / "multi_5page.pdf").read_bytes(), "application/pdf")},
        data={"mode": "every_n", "every_n": "2"},
    )
    assert zip_res.status_code == 200
    zip_bytes = _download_artifact(client, zip_res.json())
    with zipfile.ZipFile(io.BytesIO(zip_bytes)) as zf:
        assert len(zf.namelist()) == 3


def test_scenario_03_docx_to_readable_pdf(client: TestClient) -> None:
    res = client.post(
        "/api/v1/convert/to-pdf",
        files={"file": ("sample.docx", (DATA_DIR / "sample.docx").read_bytes(), "application/octet-stream")},
        data={"paper_size": "a4"},
    )
    assert res.status_code == 200
    pdf_bytes = _download_artifact(client, res.json())
    assert pdf_bytes.startswith(b"%PDF-")

    with pdfplumber.open(io.BytesIO(pdf_bytes)) as pdf:
        assert len(pdf.pages) >= 1
        full_text = "\n".join(p.extract_text() or "" for p in pdf.pages)
        assert "CrownPrism Sample Word Document" in full_text


def test_scenario_04_digital_pdf_to_editable_docx(client: TestClient) -> None:
    res = client.post(
        "/api/v1/convert/pdf-to-word",
        files={"file": ("tables_and_image.pdf", (DATA_DIR / "tables_and_image.pdf").read_bytes(), "application/pdf")},
        data={"mode": "editable"},
    )
    assert res.status_code == 200
    docx_bytes = _download_artifact(client, res.json())

    doc = DocxDocument(io.BytesIO(docx_bytes))
    text = "\n".join(p.text for p in doc.paragraphs)
    assert "CROWNPRISM DIGITAL REPORT" in text
    assert len(doc.tables) >= 1


def test_scenario_05_resize_photo_without_distortion(client: TestClient) -> None:
    res = client.post(
        "/api/v1/images/resize",
        files={"file": ("photo_large.jpg", (DATA_DIR / "photo_large.jpg").read_bytes(), "image/jpeg")},
        data={"width": "800", "height": "800", "fit": "contain", "output_format": "jpg"},
    )
    assert res.status_code == 200
    out_bytes = _download_artifact(client, res.json())
    with Image.open(io.BytesIO(out_bytes)) as img:
        assert img.size == (800, 600)


def test_scenario_06_compress_photo_under_50kb(client: TestClient) -> None:
    raw = (DATA_DIR / "photo_large.jpg").read_bytes()
    assert len(raw) > 100 * 1024

    res = client.post(
        "/api/v1/images/compress",
        files={"file": ("photo_large.jpg", raw, "image/jpeg")},
        data={"target_size_kb": "50", "output_format": "jpg", "allow_resize": "true"},
    )
    assert res.status_code == 200
    out_bytes = _download_artifact(client, res.json())
    assert len(out_bytes) <= 50 * 1024
    assert out_bytes.startswith(b"\xff\xd8\xff")
    with Image.open(io.BytesIO(out_bytes)) as img:
        assert img.width > 0 and img.height > 0


def test_scenario_07_transparent_png_to_jpeg_white_bg(client: TestClient) -> None:
    res = client.post(
        "/api/v1/images/convert",
        files=[("files", ("transparent.png", (DATA_DIR / "transparent.png").read_bytes(), "image/png"))],
        data={"target_format": "jpg", "background_color": "#FFFFFF", "quality": "92"},
    )
    assert res.status_code == 200
    body = res.json()
    assert any("alpha" in w.lower() or "transparency" in w.lower() for w in body["warnings"])
    jpg_bytes = _download_artifact(client, body)
    assert jpg_bytes.startswith(b"\xff\xd8\xff")
    with Image.open(io.BytesIO(jpg_bytes)) as img:
        assert img.mode == "RGB"
        corner = img.getpixel((5, 5))
        assert corner[0] > 245 and corner[1] > 245 and corner[2] > 245


def test_scenario_08_and_09_protect_unlock_and_reject_wrong_password(client: TestClient) -> None:
    wrong = client.post(
        "/api/v1/pdf/unlock",
        files={"file": ("protected.pdf", (DATA_DIR / "protected.pdf").read_bytes(), "application/pdf")},
        data={"password": "definitely-wrong-password"},
    )
    assert wrong.status_code == 422

    ok = client.post(
        "/api/v1/pdf/unlock",
        files={"file": ("protected.pdf", (DATA_DIR / "protected.pdf").read_bytes(), "application/pdf")},
        data={"password": "crownprism-test-pass"},
    )
    assert ok.status_code == 200
    unlocked_bytes = _download_artifact(client, ok.json())
    with pikepdf.open(io.BytesIO(unlocked_bytes)) as pdf:
        assert not pdf.is_encrypted
        assert len(pdf.pages) == 1

    prot = client.post(
        "/api/v1/pdf/protect",
        files={"file": ("doc_a.pdf", (DATA_DIR / "doc_a.pdf").read_bytes(), "application/pdf")},
        data={"user_password": "new-secret-pw", "allow_print": "true", "allow_copy": "false"},
    )
    assert prot.status_code == 200
    enc_bytes = _download_artifact(client, prot.json())
    with pytest.raises(pikepdf.PasswordError):
        pikepdf.open(io.BytesIO(enc_bytes))
    with pikepdf.open(io.BytesIO(enc_bytes), password="new-secret-pw") as pdf:
        assert len(pdf.pages) == 1


def test_scenario_10_permanent_redaction_unrecoverable(client: TestClient) -> None:
    res = client.post(
        "/api/v1/pdf/redact",
        files={"file": ("sensitive.pdf", (DATA_DIR / "sensitive.pdf").read_bytes(), "application/pdf")},
        data={"terms": "SECRET-SSN-999-88-7777"},
    )
    assert res.status_code == 200
    body = res.json()
    assert body["metadata"]["verified_unrecoverable"] is True
    redacted_bytes = _download_artifact(client, body)

    with pdfplumber.open(io.BytesIO(redacted_bytes)) as pdf:
        extracted = "\n".join(p.extract_text() or "" for p in pdf.pages)
        assert "SECRET-SSN-999-88-7777" not in extracted
    assert b"SECRET-SSN-999-88-7777" not in redacted_bytes


def test_pdf_native_existing_text_editing(client: TestClient) -> None:
    import json
    edits = [
        {
            "pageIndex": 0,
            "x": 72,
            "y": 64,
            "width": 160,
            "height": 20,
            "originalText": "PAGE-ALPHA-1",
            "newText": "CROWNPRISM-UPDATED-TEXT",
            "fontSize": 16,
            "color": "#171526",
            "bgColor": "#FFFFFF",
            "bold": True,
            "italic": False,
            "fontFamily": "helvetica",
        }
    ]
    res = client.post(
        "/api/v1/pdf/edit-text",
        files={"file": ("doc_a.pdf", (DATA_DIR / "doc_a.pdf").read_bytes(), "application/pdf")},
        data={"edits_json": json.dumps(edits)},
    )
    assert res.status_code == 200
    edited_bytes = _download_artifact(client, res.json())
    assert edited_bytes.startswith(b"%PDF-")
    with pdfplumber.open(io.BytesIO(edited_bytes)) as pdf:
        extracted = "\n".join(p.extract_text() or "" for p in pdf.pages)
        assert "CROWNPRISM-UPDATED-TEXT" in extracted
        assert "PAGE-ALPHA-1" not in extracted


def test_scenario_11_crown_docs_html_to_pdf_and_odt(client: TestClient) -> None:
    html = "<h1>Crown Docs Export</h1><p>Verified generated content.</p>"
    pdf_res = client.post("/api/v1/convert/html-to-pdf", json={"title": "mydoc", "html": html, "paper_size": "a4"})
    assert pdf_res.status_code == 200
    pdf_bytes = _download_artifact(client, pdf_res.json())
    assert pdf_bytes.startswith(b"%PDF-")

    odt_res = client.post("/api/v1/convert/html-to-odt", json={"title": "mydoc", "html": html})
    assert odt_res.status_code == 200
    odt_bytes = _download_artifact(client, odt_res.json())
    assert odt_bytes.startswith(b"PK\x03\x04")


def test_scenario_12_batch_100_images(client: TestClient) -> None:
    tiny = Image.new("RGB", (64, 64), (124, 58, 237))
    buf = io.BytesIO()
    tiny.save(buf, format="PNG")
    png_bytes = buf.getvalue()

    files = [("files", (f"img_{i:03d}.png", png_bytes, "image/png")) for i in range(100)]
    res = client.post("/api/v1/images/convert", files=files, data={"target_format": "webp", "quality": "80"})
    assert res.status_code == 200
    zip_bytes = _download_artifact(client, res.json())
    with zipfile.ZipFile(io.BytesIO(zip_bytes)) as zf:
        names = zf.namelist()
        assert len(names) == 100
        first_payload = zf.read(names[0])
        assert first_payload[:4] == b"RIFF" and first_payload[8:12] == b"WEBP"


def test_scenario_14_job_isolation_manual_delete_and_ttl_expiry(client: TestClient) -> None:
    res = client.post(
        "/api/v1/pdf/repair",
        files={"file": ("damaged_recoverable.pdf", (DATA_DIR / "damaged_recoverable.pdf").read_bytes(), "application/pdf")},
        data={"operation": "repair"},
    )
    assert res.status_code == 200
    body = res.json()
    job_id = body["job_id"]
    token = body["job_token"]

    no_tok = client.get(body["download_url"])
    assert no_tok.status_code == 401

    wrong_tok = client.get(body["download_url"], headers={"X-Job-Token": "wrong-token-value"})
    assert wrong_tok.status_code == 403

    deleted = client.delete(f"/api/v1/jobs/{job_id}", headers={"X-Job-Token": token})
    assert deleted.status_code == 200
    assert deleted.json()["deleted"] is True

    after_del = client.get(body["download_url"], headers={"X-Job-Token": token})
    assert after_del.status_code == 404
    assert not (job_store.storage_dir / job_id).exists()

    rec, exp_token = job_store.create_job_output(
        b"%PDF-1.4\n%%EOF", "ephemeral.pdf", "application/pdf", ttl_override_seconds=1
    )
    time.sleep(1.25)
    expired_dl = client.get(f"/api/v1/jobs/{rec.job_id}/download", headers={"X-Job-Token": exp_token})
    assert expired_dl.status_code == 404
    assert not (job_store.storage_dir / rec.job_id).exists()


def test_additional_conversions_ocr_security_and_cv(client: TestClient) -> None:
    empty_res = client.post(
        "/api/v1/inspect",
        files={"file": ("empty.pdf", (DATA_DIR / "empty.pdf").read_bytes(), "application/pdf")},
    )
    assert empty_res.status_code == 400

    unknown_res = client.post(
        "/api/v1/inspect",
        files={"file": ("unknown.bin", (DATA_DIR / "unknown.bin").read_bytes(), "application/octet-stream")},
    )
    assert unknown_res.status_code == 400

    spoof_res = client.post(
        "/api/v1/inspect",
        files={"file": ("fake_pdf_actually_png.pdf", (DATA_DIR / "fake_pdf_actually_png.pdf").read_bytes(), "application/pdf")},
    )
    assert spoof_res.status_code == 200
    assert spoof_res.json()["detected_format"] == "png"
    assert spoof_res.json()["extension_mismatch"] is True

    spoof_pdf_reject = client.post(
        "/api/v1/pdf/compress",
        files={"file": ("fake_pdf_actually_png.pdf", (DATA_DIR / "fake_pdf_actually_png.pdf").read_bytes(), "application/pdf")},
    )
    assert spoof_pdf_reject.status_code == 400

    for fname in ["sample.xlsx", "sample.pptx", "sample.html", "sample.md", "sample.csv", "sample.txt", "sample.rtf", "sample.svg"]:
        r = client.post(
            "/api/v1/convert/to-pdf",
            files={"file": (fname, (DATA_DIR / fname).read_bytes(), "application/octet-stream")},
        )
        assert r.status_code == 200, f"Failed converting {fname}: {r.text}"
        assert _download_artifact(client, r.json()).startswith(b"%PDF-")

    xls_res = client.post(
        "/api/v1/convert/pdf-to-excel",
        files={"file": ("tables_and_image.pdf", (DATA_DIR / "tables_and_image.pdf").read_bytes(), "application/pdf")},
    )
    assert xls_res.status_code == 200
    wb = openpyxl.load_workbook(io.BytesIO(_download_artifact(client, xls_res.json())))
    assert len(wb.sheetnames) >= 1

    ppt_res = client.post(
        "/api/v1/convert/pdf-to-pptx",
        files={"file": ("doc_a.pdf", (DATA_DIR / "doc_a.pdf").read_bytes(), "application/pdf")},
    )
    assert ppt_res.status_code == 200
    prs = Presentation(io.BytesIO(_download_artifact(client, ppt_res.json())))
    assert len(prs.slides) == 1

    img_ext = client.post(
        "/api/v1/pdf/extract",
        files={"file": ("tables_and_image.pdf", (DATA_DIR / "tables_and_image.pdf").read_bytes(), "application/pdf")},
        data={"asset_type": "images"},
    )
    assert img_ext.status_code == 200
    with zipfile.ZipFile(io.BytesIO(_download_artifact(client, img_ext.json()))) as zf:
        assert len(zf.namelist()) >= 1

    cmp_res = client.post(
        "/api/v1/pdf/compare",
        files={
            "file_a": ("doc_a.pdf", (DATA_DIR / "doc_a.pdf").read_bytes(), "application/pdf"),
            "file_b": ("revised.pdf", (DATA_DIR / "revised.pdf").read_bytes(), "application/pdf"),
        },
    )
    assert cmp_res.status_code == 200
    assert cmp_res.json()["total_changed_pages"] == 1

    pdf_comp = client.post(
        "/api/v1/pdf/compress",
        files={"file": ("tables_and_image.pdf", (DATA_DIR / "tables_and_image.pdf").read_bytes(), "application/pdf")},
        data={"preset": "balanced"},
    )
    assert pdf_comp.status_code == 200
    assert _download_artifact(client, pdf_comp.json()).startswith(b"%PDF-")

    bg_res = client.post(
        "/api/v1/images/remove-background",
        files={"file": ("photo_large.jpg", (DATA_DIR / "photo_large.jpg").read_bytes(), "image/jpeg")},
        data={"mode": "backdrop", "replacement_bg": "transparent"},
    )
    assert bg_res.status_code == 200
    with Image.open(io.BytesIO(_download_artifact(client, bg_res.json()))) as img:
        assert img.mode == "RGBA"

    up_res = client.post(
        "/api/v1/images/upscale",
        files={"file": ("transparent.png", (DATA_DIR / "transparent.png").read_bytes(), "image/png")},
        data={"scale": "2"},
    )
    assert up_res.status_code == 200
    with Image.open(io.BytesIO(_download_artifact(client, up_res.json()))) as img:
        assert img.size == (800, 600)

    gif_res = client.post(
        "/api/v1/images/gif",
        files=[("files", ("animated.gif", (DATA_DIR / "animated.gif").read_bytes(), "image/gif"))],
        data={"mode": "extract"},
    )
    assert gif_res.status_code == 200
    with zipfile.ZipFile(io.BytesIO(_download_artifact(client, gif_res.json()))) as zf:
        assert len(zf.namelist()) == 3

    scan_res = client.post(
        "/api/v1/images/scan",
        files={"file": ("ocr_sample.png", (DATA_DIR / "ocr_sample.png").read_bytes(), "image/png")},
        data={"scan_mode": "bw"},
    )
    assert scan_res.status_code == 200
    assert _download_artifact(client, scan_res.json()).startswith(b"\xff\xd8\xff")

    ocr_res = client.post(
        "/api/v1/ocr/extract",
        files={"file": ("ocr_sample.png", (DATA_DIR / "ocr_sample.png").read_bytes(), "image/png")},
        data={"language": "eng"},
    )
    assert ocr_res.status_code == 200
    assert "CROWNPRISM" in ocr_res.json()["text"].upper()

    spdf_res = client.post(
        "/api/v1/ocr/searchable-pdf",
        files={"file": ("scanned.pdf", (DATA_DIR / "scanned.pdf").read_bytes(), "application/pdf")},
        data={"language": "eng"},
    )
    assert spdf_res.status_code == 200
    spdf_bytes = _download_artifact(client, spdf_res.json())
    with pdfplumber.open(io.BytesIO(spdf_bytes)) as pdf:
        extracted_spdf = (pdf.pages[0].extract_text() or "").upper().replace(" ", "")
        assert "CROWNPRISM" in extracted_spdf
