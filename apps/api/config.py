from __future__ import annotations

import secrets
from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_prefix="CROWNPRISM_", extra="ignore")

    env: str = "development"
    api_host: str = "0.0.0.0"
    api_port: int = 8000
    web_origin: str = "http://localhost:3000"
    allow_origin_regex: str = ""
    storage_dir: Path = Path("./storage/jobs")
    job_ttl_seconds: int = 1800
    job_max_retention_seconds: int = 7200
    signing_secret: str = secrets.token_hex(32)
    max_upload_bytes: int = 104_857_600
    max_pdf_pages: int = 500
    max_image_pixels: int = 100_000_000
    max_archive_ratio: int = 25
    max_archive_files: int = 500
    rate_limit_per_minute: int = 180
    redis_url: str = "redis://localhost:6379/0"
    use_celery: bool = False


settings = Settings()
