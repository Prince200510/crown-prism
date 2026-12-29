from __future__ import annotations

import platform
import time

from engines.compression.compressor import compress_image_to_target, compress_pdf_adaptive
from engines.conversion.converter import convert_pdf_to_docx_server, convert_to_pdf_server
from engines.images.image_engine import batch_convert_images_server
from engines.pdf.pdf_engine import merge_pdfs_server, redact_pdf_permanently
from tests.fixtures.generate_fixtures import DATA_DIR, generate_all_fixtures


def _measure(label: str, fn) -> tuple[str, float]:
    t0 = time.perf_counter()
    fn()
    elapsed_ms = (time.perf_counter() - t0) * 1000.0
    return label, round(elapsed_ms, 1)


def main() -> None:
    generate_all_fixtures()
    a = (DATA_DIR / "doc_a.pdf").read_bytes()
    b = (DATA_DIR / "doc_b.pdf").read_bytes()
    c = (DATA_DIR / "doc_c.pdf").read_bytes()
    photo = (DATA_DIR / "photo_large.jpg").read_bytes()
    docx_b = (DATA_DIR / "sample.docx").read_bytes()
    tbl_pdf = (DATA_DIR / "tables_and_image.pdf").read_bytes()
    sens = (DATA_DIR / "sensitive.pdf").read_bytes()
    png = (DATA_DIR / "transparent.png").read_bytes()

    results = [
        _measure("Merge 3 PDFs (pikepdf)", lambda: merge_pdfs_server([("a.pdf", a), ("b.pdf", b), ("c.pdf", c)])),
        _measure("Compress 1600x1200 Photo <= 50 KB", lambda: compress_image_to_target(photo, "photo.jpg", 50 * 1024)),
        _measure("DOCX -> PDF", lambda: convert_to_pdf_server(docx_b, "sample.docx")),
        _measure("Digital PDF -> Editable DOCX", lambda: convert_pdf_to_docx_server(tbl_pdf, "tables.pdf")),
        _measure("Compress PDF (balanced)", lambda: compress_pdf_adaptive(tbl_pdf, "tables.pdf", preset="balanced")),
        _measure("Permanent PDF Redaction + Verification", lambda: redact_pdf_permanently(sens, "s.pdf", terms=["SECRET-SSN-999-88-7777"])),
        _measure("Batch Convert 100 PNGs -> WebP ZIP", lambda: batch_convert_images_server([(f"i_{i}.png", png) for i in range(100)], "webp")),
    ]

    print(f"Hardware: {platform.system()} {platform.release()} | {platform.processor()} | Python {platform.python_version()}")
    for label, ms in results:
        print(f"  {label}: {ms} ms")


if __name__ == "__main__":
    main()
