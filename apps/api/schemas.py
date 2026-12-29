from __future__ import annotations

from typing import Any

from pydantic import BaseModel, Field


class JobArtifactResponse(BaseModel):
    job_id: str
    job_token: str
    filename: str
    mime_type: str
    size: int
    original_size: int | None = None
    saved_percent: float | None = None
    width: int | None = None
    height: int | None = None
    page_count: int | None = None
    quality_applied: int | None = None
    download_url: str
    expires_at: str
    warnings: list[str] = Field(default_factory=list)
    constraint_message: str | None = None
    metadata: dict[str, Any] = Field(default_factory=dict)


class CapabilitiesResponse(BaseModel):
    status: str
    libreOfficeAvailable: bool
    tesseractAvailable: bool
    tesseractLanguages: list[str]
    rapidOcrAvailable: bool
    heifAvailable: bool
    avifAvailable: bool
    supportedImageInputs: list[str]
    supportedImageOutputs: list[str]
    maxUploadBytes: int
    jobTtlSeconds: int


class HtmlExportRequest(BaseModel):
    title: str = Field(default="document", max_length=120)
    html: str = Field(min_length=1, max_length=2_000_000)
    paper_size: str = Field(default="a4")
