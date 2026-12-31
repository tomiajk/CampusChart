# M08 database design

Migration [010](../../apps/api/migrations/010_ranking.sql) adds a private simulation schema. Dotted lines show logical inputs, including polymorphic references. Only the version and run links below use foreign keys.

```mermaid
erDiagram
    RULESET ||--o{ RUN : governs
    RUN ||--o| EVENT : emits
    COVERAGE ||..o{ RUN : bounds
    STATUS }o..o{ RUN : informs
    DECISION }o..o{ RUN : classifies
    MEMBERSHIP_PERIOD }o..o{ RUN : assigns
    MUSIC_REVIEW }o..o{ RUN : approves
    ENGAGEMENT_ACQUISITION }o..o{ RUN : supports
    RUN {
        uuid id PK
        uuid requester
        uuid request_id
        text version FK
        jsonb inputs
        jsonb result
    }
    EVENT {
        uuid id PK
        uuid run_id FK,UK
    }
```

| ranking object | Contents and constraints |
|---|---|
| ruleset | Version key, immutable model JSON, recorded time and optional simulation, approver and effective metadata. ng-v1 has no effective date. |
| coverage | One true singleton key. since is the earliest supported exclusive cutoff. Migration seeds observations and account erasure advances this floor because cascading deletes remove source history. |
| account_state | View combining verified email, suspension and deletion requests. |
| status | Generated bigint ID, account, artist or song UUID and kind, active flag, optional owner and revision. Triggers capture changes. Latest effective_at strictly before cutoff wins, then greatest ID. |
| decision | Generated bigint ID, kind, subject text, state, reviewer UUID, evidence of 1–1000 characters and recorded_at. Immutable history indexed by subject and descending ID. |
| run | UUID key, unique requester and request_id pair, cadence, starts_at < cutoff ≤ ends_at, version, M07 watermark, inputs and SHA-256 input_hash. created_at orders queued jobs. Only queued jobs can transition. Completed rows include result JSON and checksum. finished_at records completion or blocking. |
| event | UUID key, unique run_id, RankingRunCompleted and occurred_at. Cleanup cascades from run. |

Inputs contain artist and song eligibility, revisions, credits, decision IDs and period-scoped pseudonyms for supporters. Treat these as private. Results contain component units, shares, tie keys and exclusions. See [processing](../architecture/ranking.md) for the transaction boundary.

Separate deployment roles need schema access and trigger permissions. Source writers need status inserts and sequence access, identity and profile writers need account_state reads, and hard deletion needs coverage updates. Grant the API snapshot reads and run and decision inserts, the worker ruleset and run reads, run updates and event inserts, and the cleanup role run deletes. Restrict evidence access. Simulation expiration does not prune decision or status history.
