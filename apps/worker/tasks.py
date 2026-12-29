from __future__ import annotations

from pathlib import Path

from apps.api.config import settings
from apps.worker.celery_app import celery_app
from engines.conversion.converter import convert_to_pdf_server
from engines.ocr.ocr_engine import create_searchable_pdf_server
from engines.security.jobs import AnonymousJobStore


def _store() -> AnonymousJobStore:
    return AnonymousJobStore(
        storage_dir=settings.storage_dir,
        signing_secret=settings.signing_secret,
        ttl_seconds=settings.job_ttl_seconds,
        max_retention_seconds=settings.job_max_retention_seconds,
    )


@celery_app.task(name="apps.worker.tasks.run_office_to_pdf")
def run_office_to_pdf(input_path_str: str, filename: str, paper_size: str = "a4") -> dict[str, str]:
    input_path = Path(input_path_str)
    try:
        raw = input_path.read_bytes()
        res = convert_to_pdf_server(raw, filename, paper_size=paper_size)
        record, token = _store().create_job_output(res.data, res.filename, res.mime_type, res.metadata)
        return {"job_id": record.job_id, "job_token": token, "filename": record.output_filename}
    finally:
        if input_path.exists():
            input_path.unlink(missing_ok=True)


@celery_app.task(name="apps.worker.tasks.run_ocr_job")
def run_ocr_job(input_path_str: str, filename: str, language: str = "eng") -> dict[str, str]:
    input_path = Path(input_path_str)
    try:
        raw = input_path.read_bytes()
        pdf_bytes, out_name, meta = create_searchable_pdf_server(raw, filename, language=language)
        record, token = _store().create_job_output(pdf_bytes, out_name, "application/pdf", meta)
        return {"job_id": record.job_id, "job_token": token, "filename": record.output_filename}
    finally:
        if input_path.exists():
            input_path.unlink(missing_ok=True)


@celery_app.task(name="apps.worker.tasks.run_sweep_expired_jobs")
def run_sweep_expired_jobs() -> int:
    return _store().sweep_expired()
