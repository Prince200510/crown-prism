FROM python:3.12-slim
WORKDIR /app
ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PORT=7860 \
    CROWNPRISM_ENV=production \
    CROWNPRISM_USE_CELERY=false \
    CROWNPRISM_STORAGE_DIR=/app/storage/jobs

RUN apt-get update && apt-get install -y --no-install-recommends \
    libgl1 \
    libglib2.0-0 \
    libqpdf-dev \
    qpdf \
    libreoffice-writer-nogui \
    libreoffice-calc-nogui \
    libreoffice-impress-nogui \
    tesseract-ocr \
    tesseract-ocr-eng \
    tesseract-ocr-hin \
    && rm -rf /var/lib/apt/lists/*

COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt pillow-heif rapidocr-onnxruntime xhtml2pdf

COPY engines ./engines
COPY apps/api ./apps/api
COPY apps/worker ./apps/worker

RUN useradd -m -u 1000 user \
    && mkdir -p /app/storage/jobs \
    && chown -R user:user /app

USER user
EXPOSE 7860
CMD ["sh", "-c", "uvicorn apps.api.main:app --host 0.0.0.0 --port ${PORT:-7860} --workers ${CROWNPRISM_WORKERS:-2}"]
