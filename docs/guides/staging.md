# Public staging rehearsal

## Interactive Render deployment

Open /sign-up and choose **Start a demo**. Select fan or artist and search
for LDU (Lagoon Demo University). Use a unique fictional name. Try a different
browser profile for a second account. Signing out ends access. Staff approvals
are separate and no staff credentials are seeded.

Build apps/web and run `node stack.mjs --interactive` from infrastructure/local
against the bundled temporary cluster before rollout. Keep tests off Render.
Review [the staging data model](../database/staging-demo.md) before changes.

1. Check the Blueprint plan against the existing staging resources. Deploy
   the migration image first, with generated API and worker passwords. Verify
   the synthetic catalogue commit log and suspend the migration service.
2. Keep SESSION_SEED generated on the API and the two database passwords
   referenced from the migration service. The API image runs the server and
   a sequential worker loop with distinct logins. Sleeping pauses processing.
   Look for worker process completion after the award log. An award log alone
   does not confirm notification delivery or the staff heartbeat.
3. Match CC_WEB_ORIGIN and CC_API_ORIGIN to the assigned HTTPS hosts without
   trailing slashes. Deploy the web build and confirm Render readiness.
4. To withdraw the demo, restore the Phase 20.1 API reader image and command,
   its three module flags and the anonymous web build. Remove CC_WEB_ORIGIN
   and CC_DEMO from web. Existing synthetic rows remain. For clean data use
   a separately provisioned database and keep real accounts isolated.

## Original read-only Render deployment

Use [the staging Blueprint](../../infrastructure/render.yaml) with manual
sync against reviewed main commits. Check the assigned API hostname against
CC_API_ORIGIN before deploying the web service. Keep database external
access disabled. The migration service runs the embedded plan and reader
grants at startup, then serves an empty directory. Suspend it after success.
Resume only for planned schema work with traffic drained. Check API readiness
and the connected web chart directory before releasing traffic. Free Postgres
expires after 30 days. Keep all data disposable. Free web services share the
workspace quota and can sleep. Never use this profile for production data.

## Local rehearsal

Use a fresh isolated PostgreSQL 17 cluster with synthetic data. Never point
tests at a shared deployment. Run commands from the repository root. This
Compose file runs independently of the development stack. It serves the
Next.js web build and a read-only API. The HTML prototype stays separate.
See the [Phase 20.1 acceptance record](../testing/phase-20-1.md).

1. Assign `CC_IMAGE_TAG` the Git revision. Build once and keep that image
   for all three commands. Supply secrets through the deployment environment.
   Use a database address reachable from inside containers and verified TLS
   outside local development. Keep URLs out of logs and source control.
2. Supply `MIGRATION_DATABASE_URL` to the deployment job only. Take a verified
   snapshot before changing an existing installation. Drain traffic and pause
   workers before applying a different migration plan.

```sh
docker compose -f compose.staging.yaml build api web
docker compose -f compose.staging.yaml --profile deployment run --rm migrate
```

3. Provision `campuscharts_reader` as an independent login without ownership,
   elevated privileges or inherited application grants. As owner, using a
   protected psql service configuration for the rehearsal database, run
   `psql -v ON_ERROR_STOP=1 -f infrastructure/public-reader.sql`.
   Provide only its URL as `CC_PUBLIC_DATABASE_URL` to the API.
4. Start the API and verify the public responses with Node 22.

```sh
docker compose -f compose.staging.yaml up -d --wait api web
npm ci --prefix contracts/checks --ignore-scripts --no-audit --no-fund
node contracts/checks/check.cjs http://127.0.0.1:8080
docker compose -f compose.staging.yaml exec -T web node ready.mjs
```

Both ports bind to loopback. Route `/v1/*` and `/health/*` to port 8080
and the remaining paths to port 3000 under one staging hostname. The web
container reads the API through its internal service address. It needs no
database URL. An external proxy must terminate TLS and remove
unready instances from rotation. Compose health alone does not route traffic.
On 503, check connectivity, ledger permissions and image compatibility before
retrying. Never edit the ledger to force a match.

The optional jobs profile runs one staff operations batch. Follow the
[bootstrap guide](../modules/staff.md), confirm the staging environment and
provision a separate `CC_WORKER_DATABASE_URL` with ledger and deployment
read access and the required staff observation privileges. For the heartbeat
batch provision a separate unprivileged `campuscharts_worker` login and apply
`infrastructure/staging-worker.sql` as owner after bootstrap.
Run `docker compose -f compose.staging.yaml --profile jobs run --rm worker`.
Other jobs and write-enabled APIs require separate permission reviews.

Stop with `docker compose -f compose.staging.yaml down`. The external database
persists. To roll back, verify the previous image matches the current ledger.
If incompatible, keep traffic drained and roll forward or restore a verified
snapshot into an isolated database. Reconcile intervening writes and repeat
the probes before switching connections. Record recovery time and data loss.
