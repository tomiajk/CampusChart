# Phase 20.1 — Public staging rehearsal

30 December 2026. Local native rehearsal passed. External staging and
production deployment remain open. No cloud resource or domain was created.

Follow [local prerequisites](phase-19-2.md), install the locked dependencies
in `contracts/checks` and build the web app. Stop the interactive stack first.

```powershell
npm ci --prefix contracts/checks --ignore-scripts --no-audit --no-fund
npm run build --prefix apps/web
Set-Location infrastructure/local
node stack.mjs --public-rehearsal
```

This command creates its own PostgreSQL 17 cluster, applies migrations twice,
provisions independent reader and heartbeat roles and runs the standard Go
server and worker without the local provider adapter. The deployment marker
is synthetic. The real environment must follow staff bootstrap procedures.

The check requires a healthy worker heartbeat, the exact three public
capabilities and disabled staff and analytics routes. Chrome opens the
connected empty chart directory over loopback HTTPS. The rehearsal revokes
ledger read permission only in this disposable cluster. Readiness must
return 503 while liveness stays 204. The web probe must fail, then pass
after permission is restored. One failed probe is expected during this test.

Compose configuration validated locally. Docker Desktop failed to start
its inference socket, so the web and API image run still needs Linux CI.
Use the [deployment guide](../guides/staging.md) for the container checks.
Before exposing traffic, select a host, configure the HTTPS edge, provision
isolated database roles and secrets, verify image digests and rehearse
rollback. Keep account writes, provider access and uploads disabled in this
profile. Carry forward the [Phase 19 release checks](phase-19-30.md).
