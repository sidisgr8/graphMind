# Stage 1: Build React + TypeScript SPA
FROM node:22-alpine AS web-build

WORKDIR /web
COPY apps/web/package.json apps/web/package-lock.json* ./
RUN npm ci || npm install
COPY apps/web ./
RUN npm run build

# Stage 2: FastAPI serves both /api/v1/* and the built React SPA (same-origin cookies!)
FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1

WORKDIR /app

COPY services/api/requirements.txt ./services/api/requirements.txt
RUN pip install --no-cache-dir -r services/api/requirements.txt \
    && pip install --no-cache-dir "psycopg[binary]>=3.2,<4.0"

COPY alembic.ini pyproject.toml ./
COPY services ./services
COPY --from=web-build /web/dist ./apps/web/dist

RUN mkdir -p /app/data/storage \
    && useradd --create-home appuser \
    && chown -R appuser:appuser /app
USER appuser

EXPOSE 8000

CMD ["sh", "-c", "alembic upgrade head && uvicorn services.api.main:app --host 0.0.0.0 --port 8000"]
