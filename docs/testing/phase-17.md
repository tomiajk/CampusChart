# Phase 17 acceptance record

19 December 2026 · Local Windows amd64 · Go 1.25.5 · disposable PostgreSQL 17

## Verified locally

- Applied 001–032 and replayed the migration command. The isolated acceptance
  test checked missing history, successful replay and a modified checksum.
  Drift produced 503 while liveness returned 204 and the migrator rejected it.
- The restricted reader served badges and charts. PostgreSQL denied account
  email and private artist detail reads and ledger updates. Private analytics
  and staff routes returned 404 in the public configuration.
- Ran Go vet, build and the full database-backed test suite. Cross-built the
  four Linux commands and validated Compose configuration with both profiles.
- Compared all 185 method and path pairs across 159 paths using Chi and
  OpenAPI 0.16.0. Compiled 169 component schemas with format checks disabled.
  The [live checks](../../contracts/checks/check.cjs) exercised a native server
  with the restricted login, checking status, request IDs, cache headers and
  the public capabilities, badges and charts response bodies. Other responses
  still need broader live coverage.

## Repeat the measurements

Follow the [backend setup](../backend.md) with a fresh disposable cluster for
each suite. Run from `apps/api` with `TEST_DATABASE_URL` set after migration.

```sh
go vet ./...
go build ./...
go test -count=1 -timeout 5m ./...
go test -run '^$' -bench BenchmarkPublicHTTP -benchtime 100x -benchmem -count=3 ./internal/app
```

| Handler | Median of three run averages |
| --- | ---: |
| GET /health/ready | 0.242 ms |
| GET /v1/charts | 0.726 ms |
| GET /v1/badges | 0.306 ms |

Each run used 100 sequential in-process requests on an i5-1135G7 with
loopback PostgreSQL, 70 badge definitions and no representative chart history.
These numbers exclude HTTP transport and TLS. Measure throughput, error rates
and tail latency under concurrent load with realistic editions before sizing.

## Remaining release gates

- Confirm Linux CI race tests and the container smoke check. Local CGO was
  disabled without GCC and the Docker Desktop engine was unavailable.
- Rehearse snapshot restoration and rollback, review observability and secret
  rotation, and test dedicated write-enabled roles before broader deployment.
- Track M13 collection and summary freshness, M14 evidence storage and escalation,
  and M15 hardware emergency access, supervised recovery and external audit
  copies in their module guides. M04 remains deferred.

No deployment or frontend migration was performed.
