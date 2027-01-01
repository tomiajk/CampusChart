#!/bin/sh
# Fail closed before listening if either provider is incomplete.
set -eu
. /app/verified.env
unset CC_DEMO DEMO_API_PASSWORD DEMO_WORKER_PASSWORD READER_PASSWORD SESSION_SEED
test -n "$ACCOUNT_API_PASSWORD" && test -n "$ACCOUNT_WORKER_PASSWORD" && test -n "$ACCOUNT_SESSION_SEED" || exit 1
test -n "$CC_GOOGLE_CLIENT_ID" && test -n "$CC_GOOGLE_CLIENT_SECRET" || exit 1
case "$CC_WEB_ORIGIN" in https://*) ;; *) exit 1 ;; esac
if [ -n "${BREVO_API_KEY:-}" ] && [ -n "${RESEND_API_KEY:-}" ]; then exit 1; fi
if [ -n "${BREVO_API_KEY:-}${RESEND_API_KEY:-}" ]; then
  test -n "$CC_EMAIL_FROM" && test -z "${CC_DELIVERY_URL:-}${CC_DELIVERY_TOKEN:-}" || exit 1
else
  case "$CC_DELIVERY_URL" in https://*) ;; *) exit 1 ;; esac
  test -n "$CC_DELIVERY_TOKEN" || exit 1
fi
export CC_STAFF_ENVIRONMENT=staging PGHOST="$DB_HOST" CC_WORKER_TIMEOUT=120s
CC_IDENTITY_KEY=$(printf %s "$ACCOUNT_SESSION_SEED" | openssl dgst -sha256 -binary | openssl base64 -A)
export CC_IDENTITY_KEY
unset ACCOUNT_SESSION_SEED
(
  unset ACCOUNT_API_PASSWORD CC_GOOGLE_CLIENT_ID CC_GOOGLE_CLIENT_SECRET
  export CC_MODULES="$WORKER_MODULES" PGPASSWORD="$ACCOUNT_WORKER_PASSWORD"
  export DATABASE_URL="dbname=campuschart_accounts user=cc_account_worker port=5432 pool_max_conns=4 jit=off"
  unset ACCOUNT_WORKER_PASSWORD
  while true; do
    /app/worker || echo "Account batch failed" >&2
    sleep 10
  done
) &
export CC_MODULES="$API_MODULES" PGPASSWORD="$ACCOUNT_API_PASSWORD"
export DATABASE_URL="dbname=campuschart_accounts user=cc_account_api port=5432 pool_max_conns=8 jit=off"
export CC_GOOGLE_CALLBACK="$CC_WEB_ORIGIN/v1/auth/google/callback"
unset ACCOUNT_WORKER_PASSWORD ACCOUNT_API_PASSWORD BREVO_API_KEY RESEND_API_KEY CC_EMAIL_FROM CC_DELIVERY_URL CC_DELIVERY_TOKEN
exec /app/server
