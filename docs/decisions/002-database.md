# 002 · PostgreSQL pools, transactions and migrations

Accepted 18 December 2026 for Phase 2.

Share one pgx pool per enabled process. A database outage should leave liveness
available. The worker and catalogue keep their operation deadlines. The
connection timeout defaults to five seconds. Use pgx URI options such as
`pool_max_conns=8&pool_max_conn_idle_time=5m` to tune each role. Budget the
sum of pool limits across replicas, workers and deployment jobs against the
server connection limit. Leave capacity for administration.

Use database.InTx for multi-statement work. All statements use the supplied
transaction. A deferred rollback handles early returns and panics. A short,
independent cleanup deadline protects cancellation paths. Retrying after an
uncertain commit can duplicate work, so retries belong to each use case.
Badge processing stays a single atomic PostgreSQL statement.

Run schema upgrades separately from startup to keep DDL privileges out of
runtime services. The former manual psql workflow did not track applied
versions. Embed ordered SQL and serialize deployments with a transaction-level
advisory lock. Commit pending changes and ledger entries together. This small
runner supports transactional changes only. Large backfills and concurrent
index builds will require separate planning. See the [runbook](../database/schema.md).
