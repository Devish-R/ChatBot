# ==============================================================================
# Stage 1: Build React + TypeScript + Vite Frontend
# ==============================================================================
FROM node:22-alpine AS frontend-builder

WORKDIR /frontend

COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci --no-audit --no-fund

COPY frontend/index.html frontend/postcss.config.js frontend/tailwind.config.js frontend/tsconfig.json frontend/vite.config.ts ./
COPY frontend/src ./src

# Uses relative /api paths — no environment-specific URLs or secrets baked in
RUN npm run build


# ==============================================================================
# Stage 2: Production Runtime (Nginx + FastAPI / Uvicorn)
# ==============================================================================
FROM python:3.13-slim AS runtime

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1

# Install Nginx and create non-root user for FastAPI/Uvicorn
RUN apt-get update \
    && apt-get install -y --no-install-recommends nginx \
    && rm -rf /var/lib/apt/lists/* \
    && groupadd --system appuser \
    && useradd --system --gid appuser --no-create-home appuser

WORKDIR /app

# Install pinned Python dependencies
COPY backend/requirements.txt ./requirements.txt
RUN pip install --no-cache-dir -r requirements.txt

# Copy backend application & Alembic migrations (never .env)
COPY backend/app ./app
COPY backend/alembic ./alembic
COPY backend/alembic.ini ./alembic.ini
COPY backend/scripts ./scripts

# Copy built frontend static bundle into Nginx web root
COPY --from=frontend-builder /frontend/dist /usr/share/nginx/html

# Copy Nginx reverse-proxy config and process entrypoint
COPY docker/nginx.conf /etc/nginx/nginx.conf
COPY docker/entrypoint.sh /entrypoint.sh

# Normalize line endings (Windows CRLF -> LF) and set ownership
RUN sed -i 's/\r$//' /entrypoint.sh \
    && chmod +x /entrypoint.sh \
    && chown -R appuser:appuser /app

EXPOSE 80

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
    CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1/api/health', timeout=3)" || exit 1

ENTRYPOINT ["/entrypoint.sh"]

