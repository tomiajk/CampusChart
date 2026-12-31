# M09 database design and ERD

[011](../../apps/api/migrations/011_charts.sql) adds the publishing records and [012](../../apps/api/migrations/012_chart_delivery.sql) the calculation archive and delivery view. All tables below belong to `charts` except the two source tables. Dotted edges are logical references.

```mermaid
erDiagram
    RANKING_RULESET ||--o| ACTIVATION : authorizes
    RANKING_RUN o|..o| ACTIVATION : demonstrates
    INSTITUTION o|--o{ SERIES : scopes
    SERIES ||--o{ PROPOSAL : receives
    ACTIVATION ||--o{ PROPOSAL : permits
    CALCULATION ||..o{ PROPOSAL : verifies
    PROPOSAL ||--o| EDITION : originates
    SERIES ||--o{ EDITION : sequences
    EDITION ||--|{ REVISION : preserves
    PROPOSAL ||--o| REVISION : approved
    REVISION o|--o{ PROPOSAL : supersededBy
    REVISION ||--|{ PLACEMENT : contains
    REVISION ||--|{ EVENT : announces
    SERIES {
        uuid id PK
        text kind
        text cadence
        uuid institution FK
    }
    PROPOSAL {
        uuid id PK
        uuid series FK
        uuid previous FK
        text version FK
        text checksum
        jsonb candidates
    }
    REVISION {
        uuid id PK,FK
        uuid edition FK
        int number
    }
    PLACEMENT {
        uuid revision PK,FK
        int position PK
        uuid subject
        bigint units
    }
```

## Data dictionary

| Object | Keys, constraints and purpose |
|---|---|
| activation | One immutable approval per version. Simulation UUID and checksum survive M08 cleanup. Reviewer and effective_from record the independent decision. |
| series | Permanent UUID. Unique kind, cadence and nullable institution UUID. NULLS NOT DISTINCT gives one national series per kind and cadence. |
| calculation | Checksum key, input hash, M07 watermark, recorded_at and private aggregate JSON including the complete ordering, exclusions and credit shares. No individual fan list. |
| proposal | UUID, series, starts_at, ends_at, version, preparer, created_at, checksum and ordered candidate JSON. The optional previous revision requires a public reason of 1–500 characters. Unique by series, start, previous, checksum and preparer. |
| edition | Original proposal UUID. Unique series and period start. Omitted until first publication. |
| revision | Approved proposal UUID, edition, positive sequential number unique per edition, reviewer and published_at. The proposal points back to the prior revision on correction. |
| placement | Revision and position key, positive integer units, unique subject per revision and nonempty institution UUID array. Service bounds national rows to 100 and local rows to 50. Subject is a historical identifier independent of mutable artist data. |
| event | UUID, revision, kind and version 1. Unique per revision and kind. |
| official | View selecting the highest authorized revision number per edition. Current means greatest period start within the series. |
| delivery_v1 | Immutable event and placement join. Consumers use event_id and position for deduplication. See the [workflow](../architecture/charts.md). |

Triggers reject updates and deletes. Retain official history permanently. Erased artist or song-owner IDs become null in public projections without renumbering. Keep reviewer IDs, original records and aggregate calculations restricted. Review retention of unapproved proposals, aggregates and internal identifiers before launch.

The API needs source snapshot reads, series row locks, a shared decision-table lock and insert/read access to chart tables. Grant downstream readers access to the delivery view only. Check restricted-role permissions before deployment.
