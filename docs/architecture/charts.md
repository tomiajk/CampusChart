# M09 chart publication

```mermaid
flowchart LR
    Client[Public client] --> Reads[M09 current and archive]
    Reads --> Official[(charts.official and placements)]
    Staff --> Guard[M01 authenticated transaction]
    Guard --> Publish[M09 proposal and approval]
    Publish --> Rank[M08 closed-period calculation]
    Rank --> Sources[(M01 M02 M03 M05 M07 and integrity evidence)]
    Publish --> Archive[(Edition revisions placements and events)]
    Archive --> Official
    Archive --> View[charts.delivery_v1]
    View --> Awards[M10 award reconciliation]
    Archive --> Notices[M12 notification outbox]
    View -. planned .-> Cache[Cache consumers]
```

```mermaid
sequenceDiagram
    actor Author
    actor Reviewer
    participant API as M09
    participant Rank as M08
    participant DB as PostgreSQL
    Author->>API: Prepare closed series period
    API->>Rank: Validate cutoff, allowance and inputs
    Rank-->>API: Complete calculation and bounded placements
    API->>DB: Check prospective activation and store proposal
    Reviewer->>API: Inspect private proposal and confirm checksum
    API->>DB: Lock series and check for previous approval
    alt Already published
        API-->>Reviewer: Existing receipt
    else New approval
        API->>Rank: Recompute with integrity decisions locked
        alt Changed evidence or stale revision
            API->>DB: Roll back
            API-->>Reviewer: Conflict
        else Verified
            API->>DB: Append revision, placements and outbox in one transaction
            DB-->>API: Commit
            API-->>Reviewer: Permanent edition ID and revision ID
        end
    end
```

One transaction covers one series and period. Readers use one statement so a concurrent correction cannot divide a result between revisions. Public detail recalculates movement through the requested period. Historical corrections leave later edition IDs unchanged. Public responses require cache revalidation. Private proposals use no-store.

## Delivery contract v1

Read `charts.delivery_v1` by event_id ordered by position. Each row identifies event version and kind, series, scope, cadence, period bounds, edition, revision number and ID, previous revision, publication time, ruleset, position, subject, integer units and frozen institutions. Version 1 uses 60 units per point. The original revision emits EditionPublished once. Replacements emit EditionCorrected and AwardReconciliationRequested. For reconciliation, compare both immutable revisions and reconsider affected downstream streaks. Incremental consumers must track event IDs and revision order. M10 instead reconciles current official revisions in one snapshot. A timestamp alone is unsafe as a checkpoint across concurrent commits.

No badge tables are written here. [M10](badges.md) reads this view. [M12](notifications.md) reads the current official revision for publication and correction notices.
