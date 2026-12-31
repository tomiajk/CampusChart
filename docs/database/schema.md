# PostgreSQL design and migration guide

19 December 2026 · Phase 17 · PostgreSQL 17

## Implemented physical model

Phase 17 keeps migrations 001–032 unchanged. The isolated ledger in the ERD
describes deployment history. Its versions have no foreign keys to business
records. The migrator writes it, while API readiness and worker preflight
require schema USAGE and SELECT on `cc_meta.migrations`. An exact match covers
version, filename and checksum. It cannot detect manual changes to live tables.
See the [public reader grants](../../infrastructure/public-reader.sql) for
column-level restrictions and the [deployment guide](../guides/staging.md)
for provisioning. Grants are applied separately because login ownership
and credentials differ between environments.

```mermaid
erDiagram
    RANKING_RULESET ||--o| CHART_ACTIVATION : approves
    CHART_ACTIVATION ||--o{ CHART_PROPOSAL : permits
    CHART_SERIES ||--o{ CHART_EDITION : contains
    CHART_PROPOSAL ||--o| CHART_REVISION : authorizes
    CHART_EDITION ||--|{ CHART_REVISION : records
    CHART_REVISION ||--|{ CHART_PLACEMENT : ranks
    CHART_REVISION ||--|{ CHART_EVENT : emits
    RANKING_RULESET ||--o{ RANKING_RUN : governs
    RANKING_RUN ||--o| RANKING_EVENT : emits
    CC_META_MIGRATIONS {
        integer version PK
        text filename UK
        text sha256
        timestamptz recorded_at
        boolean baselined
    }
    IDENTITY_ACCOUNT ||--o| IDENTITY_GOOGLE : links
    IDENTITY_ACCOUNT ||--o{ IDENTITY_SESSION : owns
    IDENTITY_ACCOUNT |o--o{ IDENTITY_CHALLENGE : verifies
    IDENTITY_ACCOUNT ||--o{ IDENTITY_PROOF : authorizes
    IDENTITY_ACCOUNT ||--o{ IDENTITY_BACKUP : holds
    IDENTITY_ACCOUNT |o--o{ IDENTITY_ACTIVITY : records
    IDENTITY_ACCOUNT ||--o| IDENTITY_ACTIVATION : emits
    IDENTITY_SESSION |o--o{ IDENTITY_CHALLENGE : binds
    IDENTITY_SESSION |o--o{ IDENTITY_PROOF : binds
    IDENTITY_CHALLENGE |o--o{ IDENTITY_DELIVERY : queues
    IDENTITY_ACCOUNT ||--o| IDENTITY_DELETION : schedules
    IDENTITY_ACCOUNT |o--o{ IDENTITY_DELIVERY : owns
    IDENTITY_ACCOUNT ||--o| PROFILES_OWNER : configures
    PROFILES_OWNER ||--o| PROFILES_ARTIST : adds
    PROFILES_OWNER ||--o{ PROFILES_PREVIOUS_NAME : reserves
    PROFILES_ARTIST ||--|| PROFILES_PRIVACY : controls
    PROFILES_ARTIST ||--o{ MEMBERSHIP_PERIOD : declares
    MEMBERSHIP_INSTITUTION ||--o{ MEMBERSHIP_PERIOD : hosts
    MEMBERSHIP_INSTITUTION |o--o{ PROFILES_OWNER : affiliation
    MEMBERSHIP_INSTITUTION ||--o{ MEMBERSHIP_DEPARTMENT : groups
    MEMBERSHIP_DEPARTMENT |o--o{ PROFILES_ARTIST : optional
    IDENTITY_ACCOUNT ||--o{ MEMBERSHIP_REQUEST : submits
    PROFILES_ARTIST |o--o{ PROFILES_REPORT : concerns
    IDENTITY_ACCOUNT ||--o{ PROFILES_REPORT : files
    MUSIC_SONG ||--|{ MUSIC_REVISION : records
    MUSIC_REVISION ||--|{ MUSIC_CREDIT : orders
    MUSIC_ARTWORK |o--o{ MUSIC_REVISION : illustrates
    MUSIC_REVISION ||--o{ MUSIC_SUBMISSION : freezes
    MUSIC_SUBMISSION ||--o| MUSIC_REVIEW : receives
    MUSIC_EVENT
    MUSIC_SONG ||--o{ INTEGRATIONS_CLAIM : receives
    MUSIC_SONG ||--o{ INTEGRATIONS_RECORDING : reserves
    INTEGRATIONS_CLAIM ||--o{ INTEGRATIONS_REVIEW : receives
    INTEGRATIONS_CLAIM ||--o{ INTEGRATIONS_REPORT : receives
    PROFILES_ARTIST ||--o| INTEGRATIONS_FLOW : starts
    PROFILES_ARTIST ||--o{ INTEGRATIONS_CONNECTION : authorizes
    INTEGRATIONS_CONNECTION ||--o{ INTEGRATIONS_SYNC : permits
    INTEGRATIONS_CLAIM ||--o| INTEGRATIONS_SYNC : observes
    INTEGRATIONS_REVOCATION
    INTEGRATIONS_EVENT
    IDENTITY_ACCOUNT ||--o{ ENGAGEMENT_RELATIONSHIP : maintains
    IDENTITY_ACCOUNT ||--o{ ENGAGEMENT_EVENT : generates
    IDENTITY_ACCOUNT ||--o{ ENGAGEMENT_DAILY : deduplicates
    IDENTITY_ACCOUNT ||--o{ NOTIFICATIONS_PREFERENCE : versions
    IDENTITY_ACCOUNT ||--o{ NOTIFICATIONS_LEGACY : mirrors
    IDENTITY_ACCOUNT ||--o{ NOTIFICATIONS_NOTICE : receives
    NOTIFICATIONS_NOTICE ||--o| NOTIFICATIONS_MAIL : schedules
    NOTIFICATIONS_MAIL ||--o{ NOTIFICATIONS_ATTEMPT : records
    IDENTITY_ACCOUNT ||--o{ DISCOVERY_DISMISSAL : hides
    PROFILES_ARTIST ||--o{ DISCOVERY_DISMISSAL : dismissed
    IDENTITY_ACCOUNT ||--o{ DISCOVERY_SELECTION : selects
    DISCOVERY_DOCUMENT ||..o{ DISCOVERY_PICK : features
    DISCOVERY_DOCUMENT ||..o{ DISCOVERY_SELECTION : identifies
    IDENTITY_ACCOUNT ||--o{ ENGAGEMENT_HISTORY : owns
    IDENTITY_ACCOUNT ||--o| ENGAGEMENT_PREFERENCE : configures
    IDENTITY_ACCOUNT ||--o{ ENGAGEMENT_THROTTLE : consumes
    ENGAGEMENT_POLICY
    MUSIC_TERM
    MUSIC_QUOTA
    PROFILES_RESERVED
    PROFILES_MEDIA
    PROFILES_EVENT
    PROFILES_CLEANUP
    IDENTITY_ATTEMPT
    IDENTITY_REVIEW
    BADGES_DEFINITION ||--o{ BADGES_AWARD : classifies
    BADGES_PLACEMENT o|..o{ BADGES_AWARD : legacy
    BADGES_DEFINITION ||--|{ BADGES_RULE_VERSION : versions
    BADGES_RULE_VERSION ||--o{ BADGES_AWARD : governs
    CHART_REVISION o|--o{ BADGES_AWARD : supports
    BADGES_AWARD ||--o{ BADGES_EVENT : records
    BADGES_AWARD ||--o{ BADGES_REVIEW : resolves
    BADGES_AWARD ||--o| BADGES_PIN : features
    BADGES_DEFINITION ||--o{ BADGES_PROGRESS : measures
```

The diagram prefixes table names with their schema. See the
[badge ERD and dictionary](badges.md) for columns, composite references and
the collection view. The ledger
describes deployment history across all modules. A version can change many
tables and each table can evolve across many versions, so no badge row
references a migration. See the [identity ERD and dictionary](identity.md) for M01.
See the [profile and institution ERD](profiles-membership.md) for M02 and M03.
See the [M05 ERD, views and conversion privileges](music.md) for music releases.
See the [M06 provider ERD and dictionary](integrations.md) for claims, grants and observations.
See the [M07 ERD and data dictionary](engagement.md) for fan activity and erasure.
[M08 database design and ERD](ranking.md) covers private simulations. [M09 design and ERD](charts.md) covers publication and delivery.
[M11 design and ERD](discovery.md) covers discovery projections and private controls.
[M15 design and ERD](staff.md) covers principals, sessions, grants, approvals, incidents and audit history.

[M14 design and ERD](moderation.md) covers confidential cases, independent decisions, restrictions and appeals.

[M13 design and ERD](analytics.md) covers coverage intervals, daily keys, dated affiliations, audience snapshots and export selections.

[M12 design and ERD](notifications.md) covers role inboxes, preferences and mail attempts.

### cc_meta.migrations

The [runner](../../apps/api/migrations/migrations.go) creates this table in
the same transaction as the first deployment. All columns are required.

| Column | Meaning and constraints |
| --- | --- |
| version | Positive integer primary key. The runner requires an uninterrupted sequence starting at 1. |
| filename | Unique SQL filename including its version prefix. |
| sha256 | 64-character SHA-256 hex digest of the full file with CRLF normalized to LF. |
| recorded_at | Timestamp with time zone from the database clock when the record was inserted. |
| baselined | True only when an operator recorded the pre-existing manual migration. |

The primary key and unique constraint provide the two indexes. History
verification detects changed migration files, not manual edits to live tables.

## Deployment procedure

Migration 003 needs the PostgreSQL btree_gist extension. Enable it in
advance if the deployment role cannot install trusted extensions. Run commands from `apps/api`. Provide the deployment role through
`MIGRATION_DATABASE_URL` only in the migration environment. It needs schema
creation and ownership privileges. Runtime processes receive `DATABASE_URL`
with only their required grants. Role provisioning is external.

- Fresh database or normal upgrade — run `go run ./cmd/migrate`. A second run
  validates recorded versions and skips them. There is a two-minute deadline.
- Existing manual 001 installation — verify the original migration succeeded,
  compare the actual schema, constraints and 25 definitions to
  [001](../../apps/api/migrations/001_badges.sql), then run
  `go run ./cmd/migrate -baseline-001` once. It checks selected columns in the
  three tables and view and requires empty history. It relies on that manual
  comparison. Then run the normal command for later versions.
- Failure — stop deployment. Inspect the SQLSTATE if available, connection
  permissions and version history. Restore any altered historical files.
  Correct unapplied SQL before retrying. Use a new migration for corrections
  to committed versions. No automatic downgrade is provided.

Add the next file as `033_description.sql` and continue sequentially. Use
transaction-safe SQL without BEGIN, COMMIT, ROLLBACK or psql directives.
The runner adapts the legacy 001 wrapper only. Rebuild the tool after adding
files since Go embeds the SQL. Update this ERD and affected dictionaries.

## Disposable integration tests

Create a separate empty PostgreSQL 17 database. Never use a shared environment.
Supply its URI as TEST_DATABASE_URL. The test owner needs migration privileges
because the rollback probes exercise the ledger. Use the following PowerShell
commands in a dedicated test shell.

```powershell
$env:MIGRATION_DATABASE_URL = $env:TEST_DATABASE_URL
go run ./cmd/migrate
if ($LASTEXITCODE -ne 0) { throw "Migration failed" }
go test -count=1 ./...
go vet ./...
```

Without TEST_DATABASE_URL the database tests skip. With it, verify commit,
rollback after error, cancellation and panic, connection release, repeat
deployment, checksum mismatch, legacy baseline, failed batch rollback, HTTP
catalogue and badge processing including replay and revocation. The badge
fixture expects empty award and placement tables. CI runs the race detector.
