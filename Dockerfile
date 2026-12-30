# One image: the React UI and the FastAPI API, served by uvicorn on $PORT.
# Build: docker build -t invoiceiq .   Run: docker run -p 8080:8080 invoiceiq

# ---- 1. build the UI
FROM node:20-alpine AS ui
WORKDIR /ui
COPY frontend/package.json ./
RUN npm install --no-audit --no-fund
COPY frontend/ ./
RUN npm run build

# ---- 2. runtime
FROM python:3.12-slim
WORKDIR /app
COPY backend/requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt
COPY backend/app ./app
COPY backend/config ./config
COPY data/seed ./data/seed
COPY data/invoices ./data/invoices
COPY data/ground_truth ./data/ground_truth
COPY data/replay_cache ./data/replay_cache
COPY --from=ui /ui/dist ./static

# Non-root. /app/var holds the database and uploads. It is created empty and seeded on first start,
# so a fresh or wiped disk (Render free tier restarts) comes up with the demo data.
RUN useradd -u 1000 -m app && mkdir -p /app/var && chown -R app:app /app/var /app/data/replay_cache /app/config
USER app

ENV PYTHONUNBUFFERED=1 \
    PORT=8080 \
    DATA_DIR=/app/data \
    CONFIG_DIR=/app/config \
    STATIC_DIR=/app/static \
    DATABASE_URL=sqlite:////app/var/invoiceiq.db \
    UPLOAD_DIR=/app/var/uploads \
    LLM_MODE=replay \
    AS_OF_DATE=2026-12-26 \
    STAGE_PACE_MS=350 \
    MAX_UPLOAD_MB=5 \
    MAX_PAGES=10

EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD python -c "import os,urllib.request as u; u.urlopen('http://127.0.0.1:%s/api/health' % os.environ.get('PORT','8080'))"
# One worker on purpose: SQLite and the in-process run pool are single-process.
CMD ["sh", "-c", "exec uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8080} --proxy-headers --forwarded-allow-ips='*'"]
