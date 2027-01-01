#!/bin/sh
# Dedicated staging deployment only. No HTTP request can trigger a migration.
set -eu
: "${MIGRATION_DATABASE_URL:?}" "${READER_PASSWORD:?}"
# Explicit one-shot mode. Never run ordinary migrations or seed data here.
if [ -n "${CC_BOOTSTRAP_CONFIRM:-}${CC_OWNER_ACCOUNT:-}${CC_ADMIN_ACCOUNT:-}" ]; then
  test "${CC_BOOTSTRAP_CONFIRM:-}" = staging && test "${CC_PROVISION_ACCOUNTS:-}" = yes || exit 1
  case "$MIGRATION_DATABASE_URL" in
    */campuschart) DATABASE_URL="${MIGRATION_DATABASE_URL%/*}/campuschart_accounts" ;;
    *) exit 1 ;;
  esac
  export DATABASE_URL CC_STAFF_ENVIRONMENT=staging
  unset MIGRATION_DATABASE_URL READER_PASSWORD ACCOUNT_API_PASSWORD ACCOUNT_WORKER_PASSWORD DEMO_API_PASSWORD DEMO_WORKER_PASSWORD
  /app/staff-bootstrap
  unset DATABASE_URL CC_OWNER_ACCOUNT CC_ADMIN_ACCOUNT CC_BOOTSTRAP_CONFIRM
  exec busybox-extras httpd -f -p "${PORT:-10000}" -h /empty
fi
/app/migrate
psql -X -q -v ON_ERROR_STOP=1 "$MIGRATION_DATABASE_URL" <<'SQL'
BEGIN;
\getenv secret READER_PASSWORD
SELECT 'CREATE ROLE campuscharts_reader LOGIN NOINHERIT'
WHERE NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'campuscharts_reader')
\gexec
ALTER ROLE campuscharts_reader PASSWORD :'secret';
\i /app/public-reader.sql
COMMIT;
SQL
if [ "${CC_DEMO:-}" = synthetic ]; then
  test -n "$DEMO_API_PASSWORD" && test -n "$DEMO_WORKER_PASSWORD" || exit 1
  psql -X -q -v ON_ERROR_STOP=1 "$MIGRATION_DATABASE_URL" <<'SQL'
BEGIN;
\getenv api DEMO_API_PASSWORD
\getenv worker DEMO_WORKER_PASSWORD
SELECT 'CREATE ROLE cc_api LOGIN NOINHERIT' WHERE NOT EXISTS (SELECT FROM pg_roles WHERE rolname='cc_api')
\gexec
SELECT 'CREATE ROLE cc_worker LOGIN NOINHERIT' WHERE NOT EXISTS (SELECT FROM pg_roles WHERE rolname='cc_worker')
\gexec
ALTER ROLE cc_api PASSWORD :'api';
ALTER ROLE cc_worker PASSWORD :'worker';
\i /app/demo-grants.sql
\i /app/demo.sql
COMMIT;
SQL
  echo "Synthetic catalogue and role grants committed"
fi
if [ "${CC_PROVISION_ACCOUNTS:-}" = yes ]; then
  sh /app/accounts.sh
fi
unset ACCOUNT_API_PASSWORD ACCOUNT_WORKER_PASSWORD
unset MIGRATION_DATABASE_URL READER_PASSWORD DEMO_API_PASSWORD DEMO_WORKER_PASSWORD
echo "Reader grants committed"
# Free web instances require a listener. Suspend after verifying the ledger.
exec busybox-extras httpd -f -p "${PORT:-10000}" -h /empty
