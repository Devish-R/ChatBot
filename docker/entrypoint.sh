#!/usr/bin/env bash
set -euo pipefail

UVICORN_PID=""
NGINX_PID=""

shutdown() {
    echo "[entrypoint] Received shutdown signal, stopping Uvicorn and Nginx..."
    if [[ -n "$NGINX_PID" ]] && kill -0 "$NGINX_PID" 2>/dev/null; then
        kill -TERM "$NGINX_PID" 2>/dev/null || true
    fi
    if [[ -n "$UVICORN_PID" ]] && kill -0 "$UVICORN_PID" 2>/dev/null; then
        kill -TERM "$UVICORN_PID" 2>/dev/null || true
    fi
    wait || true
    exit 0
}

trap shutdown SIGTERM SIGINT

echo "[entrypoint] Starting FastAPI (Uvicorn) as non-root user 'appuser' on 127.0.0.1:8000..."
su -s /bin/sh appuser -c "uvicorn app.main:app --host 127.0.0.1 --port 8000 --workers 2 --proxy-headers --forwarded-allow-ips='127.0.0.1'" &
UVICORN_PID=$!

echo "[entrypoint] Starting Nginx on port 80..."
nginx -g "daemon off;" &
NGINX_PID=$!

# Exit container if either process exits unexpectedly
wait -n "$UVICORN_PID" "$NGINX_PID"
EXIT_CODE=$?
echo "[entrypoint] A managed process exited with code ${EXIT_CODE}. Stopping container..."
shutdown
exit "$EXIT_CODE"

