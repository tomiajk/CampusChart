# M10 · Award processing and visibility

```mermaid
flowchart LR
    Worker --> M10[internal/badges]
    Legacy[Legacy placements] --> M10
    M09[Official delivery v1 and current revisions] --> M10
    Music[M05 approved credits] --> M10
    Membership[M03 dated membership] --> M10
    Activity[M07 eligible actions and M08 integrity reviews] --> M10
    M10 --> Ledger[(Awards and events)]
    API --> M10
    M10 --> Guard[M01 sessions]
    M10 --> Visibility[M02 privacy and M05 availability]
    Ledger --> M12[Notification outbox]
```

```mermaid
sequenceDiagram
    participant C as M09
    participant DB as PostgreSQL
    participant W as Awards worker
    participant A as API
    C->>DB: Commit publication or correction
    W->>DB: Begin repeatable read and try transaction advisory lock
    alt Acquired
        W->>DB: Read official revisions and enabled evidence
        W->>DB: Build desired occurrence keys in temporary tables
        W->>DB: Reconcile ledger and trigger events, then commit
    else Already running
        W->>DB: Exit without processing
    end
    A->>DB: Resolve visibility and timeline in one statement
    DB-->>A: Authorized history or hidden
```

The original placement batch commits independently. The new worker reconstructs state from current official facts. A failed replay leaves no partial progress, events or corrections. A later invocation sees concurrent publications. M09 never waits on award processing. No provider or badge output enters the scoring formula.
