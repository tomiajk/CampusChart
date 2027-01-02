#!/bin/sh
# Run as migration owner only. Never copy demo rows or reuse its runtime roles.
set -eu
test -n "$ACCOUNT_API_PASSWORD" && test -n "$ACCOUNT_WORKER_PASSWORD" || exit 1
case "$MIGRATION_DATABASE_URL" in
  */campuschart) account_url="${MIGRATION_DATABASE_URL%/*}/campuschart_accounts" ;;
  *) echo "Unexpected migration database" >&2; exit 1 ;;
esac
psql -X -q -v ON_ERROR_STOP=1 "$MIGRATION_DATABASE_URL" <<'SQL'
DO $$ BEGIN
 IF EXISTS (SELECT FROM pg_database WHERE datname='campuschart_accounts'
   AND pg_get_userbyid(datdba)<>current_user) THEN
 RAISE EXCEPTION 'account database belongs to another owner';
 END IF;
END $$;
SELECT 'CREATE DATABASE campuschart_accounts' WHERE NOT EXISTS
 (SELECT FROM pg_database WHERE datname='campuschart_accounts')
\gexec
GRANT CONNECT ON DATABASE campuschart_accounts TO CURRENT_USER;
REVOKE CONNECT ON DATABASE campuschart_accounts FROM PUBLIC;
SQL
MIGRATION_DATABASE_URL="$account_url" /app/migrate
# Reuse the reviewed application grants with distinct role names, never demo.sql.
sed 's/cc_api/cc_account_api/g;s/cc_worker/cc_account_worker/g' /app/demo-grants.sql > /tmp/accounts.sql
psql -X -q -v ON_ERROR_STOP=1 "$account_url" <<'SQL'
BEGIN;
\getenv api ACCOUNT_API_PASSWORD
\getenv worker ACCOUNT_WORKER_PASSWORD
SELECT 'CREATE ROLE cc_account_api LOGIN NOINHERIT' WHERE NOT EXISTS (SELECT FROM pg_roles WHERE rolname='cc_account_api')
\gexec
SELECT 'CREATE ROLE cc_account_worker LOGIN NOINHERIT' WHERE NOT EXISTS (SELECT FROM pg_roles WHERE rolname='cc_account_worker')
\gexec
ALTER ROLE cc_account_api PASSWORD :'api';
ALTER ROLE cc_account_worker PASSWORD :'worker';
GRANT CONNECT ON DATABASE campuschart_accounts TO cc_account_api,cc_account_worker;
INSERT INTO staff.deployment(environment) VALUES ('staging') ON CONFLICT DO NOTHING;
\i /app/campuses.sql
\i /tmp/accounts.sql
\getenv founder CC_STAGING_FOUNDER_ID
\if :{?founder}
SELECT length(:'founder') > 0 AS provision \gset
\if :provision
SET LOCAL campus.founder = :'founder';
\getenv expected CC_STAGING_FOUNDER_EMAIL
\if :{?expected}
SET LOCAL campus.expected_email = :'expected';
\endif
\i /app/founder.sql
SELECT EXISTS(SELECT FROM identity.account WHERE staff AND id=:'founder' AND email_verified_at IS NOT NULL)
 AND NOT EXISTS(SELECT FROM profiles.artist WHERE account_id=:'founder' AND inactive_since IS NULL) AS isolated \gset
\if :isolated
\echo Verified founder is staff-only
\else
\quit 1
\endif
SELECT EXISTS(SELECT FROM staff.live WHERE founder_direct AND role='owner') AS direct \gset
\if :direct
\echo Staging founder direct access ready
\else
\echo Staging founder requires authenticator
\endif
\endif
\endif
SELECT (SELECT count(*) FROM music.artist) AS eligible_artists,
 (SELECT count(*) FROM music.song) AS recordings,
 (SELECT count(*) FROM music.catalogue) AS published_songs,
 (SELECT count(*) FROM charts.activation) AS activations,
 (SELECT count(*) FROM charts.proposal) AS proposals,
 (SELECT count(*) FROM charts.edition) AS editions \gset
\echo Catalogue artists :eligible_artists recordings :recordings published :published_songs chart activations :activations proposals :proposals editions :editions
COMMIT;
SQL
echo "Account database and role grants committed"
