from __future__ import annotations

import os

from celery import Celery

REDIS_URL = os.getenv("CROWNPRISM_REDIS_URL", "redis://redis:6379/0")

celery_app = Celery(
    "crownprism_worker",
    broker=REDIS_URL,
    backend=REDIS_URL,
    include=["apps.worker.tasks"],
)

celery_app.conf.update(
    task_serializer="json",
    result_serializer="json",
    accept_content=["json"],
    task_acks_late=True,
    worker_prefetch_multiplier=1,
    task_soft_time_limit=120,
    task_time_limit=180,
    task_routes={
        "apps.worker.tasks.run_office_to_pdf": {"queue": "office"},
        "apps.worker.tasks.run_ocr_job": {"queue": "ocr"},
        "apps.worker.tasks.run_sweep_expired_jobs": {"queue": "light"},
    },
    beat_schedule={
        "sweep-expired-jobs-every-5-minutes": {
            "task": "apps.worker.tasks.run_sweep_expired_jobs",
            "schedule": 300.0,
        }
    },
)
