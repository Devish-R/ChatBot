#!/usr/bin/env bash
set -euo pipefail

# ==============================================================================
# DocuMind AI — Safe Single-Container EC2 Deployment & Rollback Script
# Executed on Amazon Linux 2023 via AWS SSM (elevated privileges).
# Note: Replacing the container on host port 80 causes a brief ~5-15s downtime.
# ==============================================================================

IMAGE_TAG="${1:-}"
if [[ -z "$IMAGE_TAG" ]]; then
  echo "[deploy] ERROR: Commit SHA argument is required." >&2
  exit 1
fi

REPO_DIR="/home/ec2-user/Chatbot"
ENV_FILE="${REPO_DIR}/.env"
IMAGE_NAME="documind-ai"
CONTAINER_NAME="documind-ai"
CANDIDATE_IMAGE="${IMAGE_NAME}:${IMAGE_TAG}"
HEALTH_URL="http://localhost/api/health"

LOCK_DIR="/var/lock"
LOCK_FILE="${LOCK_DIR}/documind-ai-deploy.lock"
STATE_DIR="/var/lib/documind-ai"
HISTORY_FILE="${STATE_DIR}/deploy_history"
RETAIN_COUNT=3

# 1. Acquire exclusive EC2 deployment lock (SSM runs as root)
mkdir -p "$LOCK_DIR" "$STATE_DIR"
touch "$LOCK_FILE" "$HISTORY_FILE"
chmod 664 "$LOCK_FILE" || true
exec 9>"$LOCK_FILE"
if ! flock -w 300 9; then
  echo "[deploy] ERROR: Could not acquire deployment lock after 300s." >&2
  exit 1
fi

# 2. Pre-flight checks (never modify or bake .env)
if [[ ! -f "$ENV_FILE" ]]; then
  echo "[deploy] ERROR: Missing runtime environment file at $ENV_FILE" >&2
  exit 1
fi

wait_for_health() {
  local max_attempts=24
  local delay_seconds=5
  for attempt in $(seq 1 "$max_attempts"); do
    if curl -fsS "$HEALTH_URL" >/dev/null 2>&1; then
      return 0
    fi
    sleep "$delay_seconds"
  done
  return 1
}

start_container() {
  local image_ref="$1"
  docker run -d \
    --name "$CONTAINER_NAME" \
    --restart unless-stopped \
    -p 80:80 \
    --env-file "$ENV_FILE" \
    "$image_ref" >/dev/null
}

# 3. Record and verify previous known-good image before touching running container
PREV_IMAGE=""
if docker inspect "$CONTAINER_NAME" >/dev/null 2>&1; then
  PREV_IMAGE=$(docker inspect --format='{{.Config.Image}}' "$CONTAINER_NAME" 2>/dev/null || true)
  if [[ -n "$PREV_IMAGE" ]] && ! docker image inspect "$PREV_IMAGE" >/dev/null 2>&1; then
    PREV_IMAGE=$(docker inspect --format='{{.Image}}' "$CONTAINER_NAME" 2>/dev/null || true)
  fi
fi

if [[ -z "$PREV_IMAGE" && -s "$HISTORY_FILE" ]]; then
  LAST_GOOD_TAG=$(tail -n 1 "$HISTORY_FILE" | tr -d '[:space:]')
  if [[ -n "$LAST_GOOD_TAG" ]] && docker image inspect "${IMAGE_NAME}:${LAST_GOOD_TAG}" >/dev/null 2>&1; then
    PREV_IMAGE="${IMAGE_NAME}:${LAST_GOOD_TAG}"
  fi
fi

if [[ -n "$PREV_IMAGE" ]]; then
  if ! docker image inspect "$PREV_IMAGE" >/dev/null 2>&1; then
    echo "[deploy] ERROR: Previous image reference '$PREV_IMAGE' is not available locally." >&2
    exit 1
  fi
  echo "[deploy] Verified previous known-good image for rollback: $PREV_IMAGE"
else
  echo "[deploy] No previous working image found (initial deployment)."
fi

# 4. Build new image while existing container remains up
echo "[deploy] Building Docker image $CANDIDATE_IMAGE ..."
if ! docker build -t "$CANDIDATE_IMAGE" "$REPO_DIR"; then
  echo "[deploy] ERROR: Docker build failed. Existing container was not modified." >&2
  exit 1
fi

# 5. Swap container (brief ~5-15s downtime on port 80)
echo "[deploy] Stopping previous container (if running) and starting $CANDIDATE_IMAGE ..."
docker rm -f "$CONTAINER_NAME" >/dev/null 2>&1 || true

DEPLOY_OK=true
if ! start_container "$CANDIDATE_IMAGE"; then
  echo "[deploy] ERROR: Failed to start new container $CANDIDATE_IMAGE." >&2
  DEPLOY_OK=false
elif ! wait_for_health; then
  echo "[deploy] ERROR: Health check failed at $HEALTH_URL for $CANDIDATE_IMAGE." >&2
  DEPLOY_OK=false
fi

# 6. Automatic rollback on failure
if [[ "$DEPLOY_OK" != "true" ]]; then
  echo "[deploy] === Failed Container Logs ===" >&2
  docker logs --tail 100 "$CONTAINER_NAME" >&2 || true
  docker rm -f "$CONTAINER_NAME" >/dev/null 2>&1 || true

  if [[ -z "$PREV_IMAGE" ]]; then
    echo "[deploy] ERROR: Initial deployment failed; no previous image exists for rollback." >&2
    docker rmi -f "$CANDIDATE_IMAGE" >/dev/null 2>&1 || true
    exit 1
  fi

  echo "[deploy] Attempting rollback to previous working image: $PREV_IMAGE ..."
  if ! start_container "$PREV_IMAGE" || ! wait_for_health; then
    echo "[deploy] CRITICAL: Rollback to $PREV_IMAGE also failed! Preserving $PREV_IMAGE for manual recovery." >&2
    docker logs --tail 100 "$CONTAINER_NAME" >&2 || true
    exit 1
  fi

  echo "[deploy] Rollback to $PREV_IMAGE succeeded. Removing failed candidate image $CANDIDATE_IMAGE ..."
  docker rmi -f "$CANDIDATE_IMAGE" >/dev/null 2>&1 || true
  exit 1
fi

# 7. Post-success tagging, history retention (latest 3 SHA images), and safe cleanup
docker tag "$CANDIDATE_IMAGE" "${IMAGE_NAME}:latest"

TMP_HISTORY=$(mktemp)
grep -vxF "$IMAGE_TAG" "$HISTORY_FILE" > "$TMP_HISTORY" || true
echo "$IMAGE_TAG" >> "$TMP_HISTORY"
mv "$TMP_HISTORY" "$HISTORY_FILE"

TOTAL_ENTRIES=$(wc -l < "$HISTORY_FILE")
if (( TOTAL_ENTRIES > RETAIN_COUNT )); then
  DELETE_COUNT=$(( TOTAL_ENTRIES - RETAIN_COUNT ))
  head -n "$DELETE_COUNT" "$HISTORY_FILE" | while IFS= read -r OLD_TAG; do
    if [[ -n "$OLD_TAG" && "$OLD_TAG" != "$IMAGE_TAG" ]]; then
      echo "[deploy] Removing old image ${IMAGE_NAME}:${OLD_TAG} ..."
      docker rmi "${IMAGE_NAME}:${OLD_TAG}" >/dev/null 2>&1 || true
    fi
  done
  tail -n "$RETAIN_COUNT" "$HISTORY_FILE" > "${HISTORY_FILE}.new"
  mv "${HISTORY_FILE}.new" "$HISTORY_FILE"
fi

echo "[deploy] Cleaning up obsolete stopped DocuMind AI containers..."
docker ps -a --filter "status=exited" --filter "status=dead" --format '{{.ID}} {{.Image}} {{.Names}}' \
  | awk -v img="${IMAGE_NAME}" -v cname="${CONTAINER_NAME}" '$2 ~ ("^" img "(:|$)") || $3 == cname { print $1 }' \
  | xargs -r docker rm >/dev/null 2>&1 || true

echo "[deploy] SUCCESS: Deployed $CANDIDATE_IMAGE and verified $HEALTH_URL."

