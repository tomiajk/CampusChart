# 011 · Reconcile stable award occurrences

19 December 2026 · Staging

A changed placement may invalidate later movement, firsts and streaks. Replaying only the changed edition would leave those awards stale. Rebuild desired keys from a repeatable PostgreSQL snapshot, serialize workers with a transaction advisory lock and compare only enabled rules. This costs work proportional to retained history. Measure memory, temporary disk and runtime before replacing replay with per-series checkpoints.

Keep the original bigint award ID across restoration and send it to JavaScript as a string to avoid integer precision loss. Version and revision are evidence. A single milestone keeps one key even when its qualifying date moves. Audit events commit with changes. Staff reconsideration releases a manual hold for worker validation and cannot directly grant a medal.
