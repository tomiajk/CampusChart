#!/bin/sh
# Dedicated staging deployment only. No HTTP request can trigger a migration.
set -eu
: "${MIGRATION_DATABASE_URL:?}" "${READER_PASSWORD:?}"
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
unset MIGRATION_DATABASE_URL READER_PASSWORD
echo "Reader grants committed"
# Free web instances require a listener. Suspend after verifying the ledger.
exec busybox-extras httpd -f -p "${PORT:-10000}" -h /empty
