#!/bin/sh
# One sequential batch per minute while the free web instance is awake.
set -eu
. /app/demo.env
export CC_STAFF_ENVIRONMENT=staging CC_DEMO=synthetic PGHOST="$DB_HOST"
test -n "$DEMO_API_PASSWORD" && test -n "$DEMO_WORKER_PASSWORD" && test -n "$SESSION_SEED" || exit 1
unset READER_PASSWORD
(
  unset DEMO_API_PASSWORD SESSION_SEED
  export CC_MODULES="$WORKER_MODULES" PGPASSWORD="$DEMO_WORKER_PASSWORD"
  # Avoid compilation overhead on the small staging notification outbox.
  export CC_WORKER_TIMEOUT=120s
  export DATABASE_URL="dbname=campuschart user=cc_worker port=5432 pool_max_conns=4 jit=off"
  unset DEMO_WORKER_PASSWORD
  while true; do
    /app/worker || echo "Staging batch failed, retrying next minute" >&2
    sleep 60
  done
) &
CC_IDENTITY_KEY=$(printf %s "$SESSION_SEED" | openssl dgst -sha256 -binary | openssl base64 -A)
export CC_IDENTITY_KEY CC_MODULES="$API_MODULES" PGPASSWORD="$DEMO_API_PASSWORD"
export DATABASE_URL="dbname=campuschart user=cc_api port=5432 pool_max_conns=8 jit=off"
unset DEMO_WORKER_PASSWORD DEMO_API_PASSWORD SESSION_SEED
exec /app/server
