#!/usr/bin/env bash
# Starts the web app from a built image with made-up values, and checks that it
# answers and turns away a request that names no owner. Then runs the worker's
# reset command, which loads the worker's packages.

set -euo pipefail

IMAGE="$1"
NAME="job-finder-image-check-$$"
WAIT_SECONDS=90
BLOCKED=403

trap 'docker logs "$NAME" 2>&1 | tail -20; docker rm --force "$NAME" >/dev/null' EXIT

docker run --detach --name "$NAME" --platform linux/amd64 \
  --publish 127.0.0.1::3000 \
  --env HOSTNAME=0.0.0.0 \
  --env OWNER_LOGIN=owner@example.com \
  --env APP_ORIGIN=http://localhost:3000 \
  --env DATABASE_PATH=/tmp/job-finder.sqlite \
  --env TOKEN_ENC_KEY="$(openssl rand -base64 32)" \
  --env GMAIL_CLIENT=fake \
  "$IMAGE" >/dev/null

address="$(docker port "$NAME" 3000/tcp | head -1)"
status=000
deadline=$((SECONDS + WAIT_SECONDS))
while [ "$status" = "000" ] && [ "$SECONDS" -lt "$deadline" ]; do
  sleep 1
  status="$(curl --silent --max-time 5 --output /dev/null --write-out '%{http_code}' "http://$address/" || true)"
done

if [ "$status" != "$BLOCKED" ]; then
  echo "The web app answered ${status} to a request with no owner, not ${BLOCKED}." >&2
  exit 1
fi
docker exec "$NAME" node /app/applications/worker/reset-sign-in.ts
echo "The image starts, blocks strangers and holds the worker."
