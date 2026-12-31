# Backend guide · 19 December 2026

The first staging increment is a Go modular monolith. The existing HTML prototype
continues to use local sample data. Nothing here deploys a public service.

Phase 0 reconciled staging commit `3d5d145` on 17 December 2026. See the
[runtime and dependency diagrams](architecture/staging.md) and
[database design and ERD](database/schema.md). These describe the staging code.
[M10 policy](badges-proposal.md) provisionally adopts 70 definitions. The
original 25 codes remain stable. See [Phase 11 setup and flags](modules/badges.md) for all 70 after migration 014.

## Server and worker startup

From `apps/api`, run `go run ./cmd/server` with empty `CC_MODULES` for a
database-free check. GET /health/live returns 204 and GET /v1/badges returns
404. Ctrl+C initiates shutdown. See the [lifecycle decision](decisions/001-process-lifecycle.md).

Both executables read the process environment once. The
[example](../apps/api/.env.example) is a reference file and is never loaded
automatically. Restart after changes. Durations require a positive value and
a Go time unit, for example 500ms or 1m.

| Variable | Default | Applies to |
| --- | --- | --- |
| CC_MODULES | Empty | Both processes validate the comma-separated allowlist |
| CC_LOG_LEVEL | info | JSON logs on stderr, debug, info, warn or error |
| CC_LISTEN | 127.0.0.1:8080 | Server host and numeric port, 0 selects a free port |
| CC_SHUTDOWN_TIMEOUT | 10s | Server grace period for active HTTP requests |
| CC_WORKER_TIMEOUT | 30s | Enabled worker jobs including pool setup |
| DATABASE_URL | Unset | Enabled database-backed API or worker capabilities |

## Phase 4 identity

Read the [M01 setup and request guide](modules/identity.md) before enabling
identity. Apply every migration, including the Phase 5 delivery extension. Identity is disabled by default.
Use HTTPS for secure cookies. Live delivery and Google sign-in require
separately provisioned credentials. Keep runtime roles separate from migration
and test owners.

## Phase 5 profiles and institutions

Follow the [M02/M03 guide](modules/profiles-membership.md) for onboarding,
institution registration, storage and worker configuration. Migrations 003
and 004 are required, including for identity delivery. Directory reads can
run independently of login. Private profile routes use the M01 cookie and
mutation header. The public /@{name} URL sits outside the /v1 API prefix.

## Phase 6 music releases

Apply migrations 005 and 006. See the [music guide](modules/music.md) for
independent server and worker switches, the [database guide](database/music.md)
for conversion privileges and the [release sequence](architecture/music.md).
Manual entry works independently of provider integration and M04.

## Phase 7 provider integrations

Apply migrations 007 and 008, including the [cleanup trigger permissions](database/integrations.md).
See [provider setup and acceptance](modules/integrations.md) and [sequence diagrams](architecture/integrations.md).
Link-only deployments need no provider credentials. Account access and polling
remain disabled until separately enabled after provider review.

## Phase 8 fan engagement

Apply migration 009 before deploying the [library and engagement API](modules/engagement.md).
Schedule engagement.cleanup separately. See the [database design](database/engagement.md)
and [workflow diagrams](architecture/engagement.md). Public counters expose
aggregates only. M08 scoring remains separate.

## Phase 9 private ranking

[Run M08 simulations](modules/ranking.md) after migration 010. Private previews,
computation and retention have independent switches. No chart is published.

## Phase 10 chart publication

[Prepare, approve and read editions](modules/charts.md) after migrations 011 and
012. M09 is disabled by default. Approval applies prospectively.

## Phase 12 discovery

[Configure M11](modules/discovery.md) after migration 015. PostgreSQL requires
unaccent and pg_trgm. Public reads work independently of personalized feeds.
Schedule discovery.cleanup alongside engagement history retention.

## Phase 17 staging rehearsal

Follow the [deployment guide](guides/staging.md) and [acceptance record](testing/phase-17.md).
Check `GET /health/live` for process health and `GET /health/ready` before
routing traffic. Database-backed configurations require access to the migration
ledger. The worker performs the same compatibility check before processing.
A failed probe does not disable handlers. The proxy must honor readiness.

## Phase 16 staff governance

Apply migrations through 032 before enabling the new API. Follow the
[staff bootstrap guide](modules/staff.md). Existing staff and admin routes
now require staff.access, a separate staff cookie and a live role grant.
The legacy account flag alone cannot authorize them. Preserve independent
staging and production databases, identity keys and delivery destinations.

## Phase 15 moderation

Apply through migration 027. See [M14 setup, review workflow and limitations](modules/moderation.md).
Existing sanctions remain effective with intake and review switches off.

## Phase 14 private artist analytics

Apply through migration 023. See [M13 setup, acceptance checks and limits](modules/analytics.md).
Schedule analytics.cleanup separately from collection. Use a fresh disposable
database for each full suite so the identity delivery worker sees only current
fixture keys.

## Phase 13 notifications

Apply through migration 019. See [M12 flags and sink setup](modules/notifications.md).
Keep the existing identity.delivery worker running independently. Optional email
requires a dedicated HTTPS staging sink. Use a consistent identity key for each
environment and isolate gateway fixtures from other test databases.

## HTTP interface

The [OpenAPI contract](../contracts/openapi.yaml) is version 0.16.0.
The URL prefix stays /v1. Successful badge reads still return an array.
Clients previously reading plain-text errors should now inspect JSON
`code` and use `request_id` for support. For example, a disabled catalogue
returns HTTP 404 with the following shape.

```json
{"code":"not_found","request_id":"3fa85f6457174562b3fc2c963f66afa6"}
```

From a second PowerShell terminal with the server running, check the public
feature list and its correlation header.

```powershell
$response = Invoke-WebRequest http://127.0.0.1:8080/v1/capabilities
$response.Headers['X-Request-ID']
$response.Content
```

| CC_MODULES at server startup | Public names | GET /v1/badges |
| --- | --- | --- |
| Empty or badges.awards alone | [] | 404 |
| badges.catalogue | ["badges.catalogue"] | 200 when available, 503 on dependency failure |
| badges.catalogue,badges.awards | ["badges.catalogue"] | 200 when available, 503 on dependency failure |

A configured feature can be unavailable. Handle 503 independently of the
public capability list. For 429, wait at least the Retry-After interval
before retrying. All current browser reads assume same-origin access.
See the [request flow](architecture/staging.md) and [HTTP decisions](decisions/003-http.md).

## Local run with PostgreSQL

Use Go 1.25.5 or later and PostgreSQL 17. From the repository root set
POSTGRES_PASSWORD locally and run docker compose up -d postgres, or use a
dedicated empty database. Supply MIGRATION_DATABASE_URL to the migration command
and DATABASE_URL to runtime processes. See [migration and testing instructions](database/schema.md)
before upgrading an existing installation.
Keep credentials outside source control. Run these PowerShell commands from apps/api.

~~~powershell
go run ./cmd/migrate
if ($LASTEXITCODE -ne 0) { throw "Migration failed" }
Remove-Item Env:MIGRATION_DATABASE_URL
$env:CC_MODULES="badges.catalogue"
go run ./cmd/server
~~~

GET http://127.0.0.1:8080/v1/badges returns the catalogue. GET /health/live is
process liveness only. CC_LISTEN overrides the address. In another terminal
with DATABASE_URL set, run the worker on demand or on a schedule.

~~~powershell
$env:CC_MODULES="badges.awards"
go run ./cmd/worker
~~~

Use a separate empty migrated test database for TEST_DATABASE_URL. Run
`go test ./...` and `go vet ./...` from apps/api. The integration suite
runs the SQL fixture automatically. Use an isolated cluster with CREATEDB, CREATEROLE and permission to SET ROLE to the test role. CI also runs the race detector.
Never point test jobs at staging or production.

## Module contract

- A module owns its tables, migrations, domain rules, routes, jobs and tests.
  The commands delegate wiring and cleanup to internal/app.
  Keep business logic out of both commands.
  Expose narrow Go interfaces or versioned events.
- CC_MODULES is a comma-separated allowlist per process. Empty enables no
  features. Unknown names fail startup. Restart after changes. Do not load
  disabled handlers, jobs, credentials or provider clients. Disabling a
  consumer preserves pending work and history. Liveness remains available.
- Add a switch and tests for enabled, disabled, missing dependency and replay
  behavior with each new feature. UI visibility alone never controls access.
  Future private capabilities require identity and authorization even if enabled.
- Separate staging and production databases, storage buckets, credentials and
  provider callbacks. Give the catalogue read-only access to definitions.
  Give workers only the table and sequence permissions required for their job.
  Keep migration privileges separate. Provisioning remains outstanding.

## Badge catalogue and award rules

The table summarizes the initial 25 definitions. Codes are stable. Display names
can change. These thresholds are staging defaults pending product review.

| Recipient | Codes | Trigger | Repeat rule |
|---|---|---|---|
| Artist or song | {artist,song}.{weekly,monthly,yearly}.{gold,silver,bronze} | Exact final position 1, 2 or 3 respectively | One per published chart edition, 18 definitions |
| Artist | artist.weekly.breakthrough | Improve by at least 10 places from previous week | Each qualifying edition |
| Artist | artist.weekly.regular | Consecutive weekly appearances | At 8, 16, 24 and every further block of eight |
| Fan | fan.join | Activate a verified account | Once |
| Fan | fan.collector | Save three distinct songs | Once |
| Fan | fan.scout | Favourite two distinct artists | Once |
| Fan | fan.explorer | Follow artists across three institutions | Once |
| Fan | fan.music | Like five distinct songs | Once |

M09 supplies one placement per ranked subject and revision through
[delivery v1](architecture/charts.md). M10 reconciles the current official revisions. Reuse the edition UUID on retries. A chart
series fixes subject type, institution or nationwide scope, and cadence. Derive
previous position and streak from that series only. A gap resets the streak
and supplies no previous position. Publication never waits for the worker.

The legacy batch handles up to 250 placements. Current M09 replay scans all retained official results. The ledger preserves
each occurrence. The collection view groups active awards by subject, badge
and institution. Three nationwide weekly wins display as Champion ×3 with three
drill-down dates. Institution wins, monthly wins and song wins stay separate.
Revocation preserves the record and requires a reason. Manual holds survive replay. Independent reconsideration allows the next worker pass to revalidate evidence. Song awards remain separate from artist medals. See [M10](modules/badges.md) for fan activity, review and retention limits.

## Data ownership · identity, profiles, membership and badges implemented, other modules proposed

Use UUIDs, UTC timestamps and database constraints. Use Africa/Lagos calendar
boundaries for proposed edition dates. Store media in private object storage,
keeping keys, owner, type, checksum and lifecycle metadata in PostgreSQL.

| Module | PostgreSQL records and boundaries |
|---|---|
| Identity | Account, verified email, optional verified phone, login identities keyed by issuer and subject, hashed one-time challenges with expiry and attempt limits, revocable session digests |
| Profiles and institutions | [Profiles and membership](database/profiles-membership.md), including private fan data and dated institution history |
| Verification | Review state, evidence reference, reviewer and decision history. Restrict evidence access and approve deletion deadlines before collecting documents |
| [Music](modules/music.md) | Canonical song, artist credits, release revisions, moderation decisions and artwork keys |
| [Engagement](modules/engagement.md) | Current collections, immutable changes, daily uniqueness, history, preferences and private recap views |
| Charts | Immutable published edition, ruleset version, subject, institution snapshot, score and rank. Use only eligible CampusCharts activity |
| [Notifications](modules/notifications.md) | Role inboxes, preference history, optional mail jobs and attempts |
| Analytics | Aggregates by subject, institution and time bucket. Separate provider snapshots by source, metric, measured time, value and availability |
| Moderation | Reports, cases, appeals and restricted audit history |
| Integrations | Provider identities, encrypted grants, linked recordings, ownership review and sync status. Separate credentials from public URLs |

PostgreSQL is the source of truth. Add Redis only for measured caching or
coordination needs. Decide retention, data export, erasure and audit policies
before real users enter staging. Keep provider data out of the chart pipeline.

## External connection design and conditional adapters

Give each provider an independent switch. Disable new connections, imports
and polling when off. Preserve disconnect and data removal through account
management. Keep manual song creation independent of every provider.

1. Authenticate the artist. Create a short-lived single-use authorization
   request bound to user, provider and callback. Use state, PKCE where supported
   and least-privilege scopes. Exchange codes server-side and keep tokens
   encrypted with managed keys. Never ask for platform passwords.
2. Resolve the provider account ID. A login with Google does not prove YouTube
   channel or track ownership. Store the channel separately from login.
3. Select a connected recording or parse a supported HTTPS URL. Extract a
   canonical provider ID using an allowlist. Never fetch arbitrary submitted URLs.
   Preview title, artist, version and destination before confirmation.
4. Attach approved versions to one song. Enforce uniqueness by provider and
   recording ID. Route disputed credits and Topic recordings to manual review.
   A link alone never proves ownership. Expired grants pause sync and prompt
   reconnection. Disconnect revokes credentials and stops jobs.
5. Keep hidden or unavailable counts null with a reason. Review provider access,
   allowed storage, expiry, deletion and branding before enabling each adapter.

| Adapter | Proposed first release |
|---|---|
| [YouTube](https://developers.google.com/youtube/v3/docs/channels/list) | Google authorization and channel selection, video IDs, manual review for unmatched versions |
| [SoundCloud](https://developers.soundcloud.com/docs/api/guide) | OAuth account association and track selection after app access is confirmed |
| Audiomack | Manual URLs first. Defer authenticated imports until developer approval and access terms are verified |
| [Spotify](https://developer.spotify.com/documentation/web-api/reference/get-track) | Link only, no artist login requirement |
| [Apple Music](https://developer.apple.com/documentation/applemusicapi/songs) | Link only, retain storefront and song identifier |

## Before launch

Review the [remaining release gates](testing/phase-17.md) and the
[module requirements](modules.md) before enabling additional capabilities.
