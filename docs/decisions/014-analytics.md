# 014 · Recompute private reports from committed data

19 December 2026 · Adopted for staging

M07 already records reversible relationships and the source of eligibility.
Its daily key cannot distinguish two destinations for one recording. Extending
that key would change existing recap behavior. M13 therefore writes a small
daily projection in the M07 transaction. A rollback, including throttling,
removes both writes. Profile and relationship capture uses transaction-local
settings because pgx returns connections to a pool.

Use read-time replay and exact distinct sets for staging. This exposes late
changes and deletions immediately and avoids a second scoring pipeline.
A scheduled worker handles expiry and access cleanup. The trade-off is query
and memory cost proportional to the scoped ledger. Benchmark large catalogues
before deployment. A future worker can checkpoint opening balances and process
late changes if load requires materialization.

Persist short-lived export selections. Regenerate the redacted result on
download so permission changes and account erasure apply immediately. This
avoids storing sensitive files and means a corrected download may differ
from an earlier preview. Missing heartbeats invalidate affected periods.
Changing deployment flags requires coordinated rollout across replicas.
