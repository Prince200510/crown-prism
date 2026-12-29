from __future__ import annotations

import hashlib
import hmac
import json
import secrets
import shutil
import threading
import time
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path

from engines.security.validation import sanitize_filename


@dataclass
class JobRecord:
    job_id: str
    token_hash: str
    output_filename: str
    mime_type: str
    size: int
    created_at: float
    last_accessed_at: float
    expires_at: float
    max_expires_at: float
    metadata: dict[str, object]


class AnonymousJobStore:
    def __init__(
        self,
        storage_dir: Path,
        signing_secret: str,
        ttl_seconds: int = 1800,
        max_retention_seconds: int = 7200,
    ) -> None:
        self.storage_dir = storage_dir.resolve()
        self.storage_dir.mkdir(parents=True, exist_ok=True)
        self._secret = signing_secret.encode("utf-8")
        self.ttl_seconds = ttl_seconds
        self.max_retention_seconds = max_retention_seconds
        self._lock = threading.RLock()

    def _hash_token(self, token: str) -> str:
        return hmac.new(self._secret, token.encode("utf-8"), hashlib.sha256).hexdigest()

    def _job_dir(self, job_id: str) -> Path:
        if not job_id.isalnum() or len(job_id) < 12 or len(job_id) > 64:
            raise ValueError("Invalid job identifier.")
        resolved = (self.storage_dir / job_id).resolve()
        if resolved.parent != self.storage_dir:
            raise ValueError("Invalid job directory path.")
        return resolved

    def create_job_output(
        self,
        output_bytes: bytes,
        filename: str,
        mime_type: str,
        metadata: dict[str, object] | None = None,
        ttl_override_seconds: int | None = None,
    ) -> tuple[JobRecord, str]:
        job_id = secrets.token_hex(16)
        raw_token = secrets.token_urlsafe(32)
        safe_name = sanitize_filename(filename)
        now = time.time()
        ttl = ttl_override_seconds if ttl_override_seconds is not None else self.ttl_seconds
        expires = now + ttl
        max_expires = now + min(max(ttl, 1), self.max_retention_seconds)

        with self._lock:
            job_dir = self._job_dir(job_id)
            job_dir.mkdir(parents=True, exist_ok=False)
            payload_path = job_dir / "output.bin"
            payload_path.write_bytes(output_bytes)
            record = JobRecord(
                job_id=job_id,
                token_hash=self._hash_token(raw_token),
                output_filename=safe_name,
                mime_type=mime_type,
                size=len(output_bytes),
                created_at=now,
                last_accessed_at=now,
                expires_at=expires,
                max_expires_at=max_expires,
                metadata=metadata or {},
            )
            (job_dir / "meta.json").write_text(
                json.dumps(record.__dict__),
                encoding="utf-8",
            )
        return record, raw_token

    def create_working_dir(self) -> Path:
        work_id = f"work_{secrets.token_hex(12)}"
        work_dir = self.storage_dir / work_id
        work_dir.mkdir(parents=True, exist_ok=True)
        return work_dir

    def remove_working_dir(self, work_dir: Path) -> None:
        try:
            resolved = work_dir.resolve()
            if resolved.parent == self.storage_dir and resolved.exists():
                shutil.rmtree(resolved, ignore_errors=True)
        except Exception:
            pass

    def _load_record(self, job_dir: Path) -> JobRecord | None:
        meta_path = job_dir / "meta.json"
        if not meta_path.exists():
            return None
        try:
            raw = json.loads(meta_path.read_text(encoding="utf-8"))
            return JobRecord(**raw)
        except Exception:
            return None

    def authorize_and_get(self, job_id: str, token: str) -> tuple[JobRecord, Path]:
        with self._lock:
            job_dir = self._job_dir(job_id)
            record = self._load_record(job_dir)
            if record is None:
                raise FileNotFoundError("Job not found or already deleted.")
            now = time.time()
            if now >= record.expires_at or now >= record.max_expires_at:
                shutil.rmtree(job_dir, ignore_errors=True)
                raise FileNotFoundError("Job expired and has been permanently deleted.")
            provided_hash = self._hash_token(token)
            if not hmac.compare_digest(provided_hash, record.token_hash):
                raise PermissionError("Unauthorized job access token.")
            payload_path = job_dir / "output.bin"
            if not payload_path.exists():
                shutil.rmtree(job_dir, ignore_errors=True)
                raise FileNotFoundError("Job output no longer exists.")
            record.last_accessed_at = now
            record.expires_at = min(now + self.ttl_seconds, record.max_expires_at)
            (job_dir / "meta.json").write_text(json.dumps(record.__dict__), encoding="utf-8")
            return record, payload_path

    def delete_job(self, job_id: str, token: str) -> bool:
        with self._lock:
            job_dir = self._job_dir(job_id)
            record = self._load_record(job_dir)
            if record is None:
                return False
            provided_hash = self._hash_token(token)
            if not hmac.compare_digest(provided_hash, record.token_hash):
                raise PermissionError("Unauthorized deletion attempt.")
            shutil.rmtree(job_dir, ignore_errors=True)
            return True

    def sweep_expired(self) -> int:
        deleted = 0
        now = time.time()
        with self._lock:
            if not self.storage_dir.exists():
                return 0
            for child in self.storage_dir.iterdir():
                if not child.is_dir():
                    continue
                if child.name.startswith("work_"):
                    age = now - child.stat().st_mtime
                    if age > 900:
                        shutil.rmtree(child, ignore_errors=True)
                        deleted += 1
                    continue
                record = self._load_record(child)
                if record is None or now >= record.expires_at or now >= record.max_expires_at:
                    shutil.rmtree(child, ignore_errors=True)
                    deleted += 1
        return deleted

    @staticmethod
    def iso_timestamp(epoch: float) -> str:
        return datetime.fromtimestamp(epoch, tz=timezone.utc).isoformat()
