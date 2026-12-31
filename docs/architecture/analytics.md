# Phase 14 architecture

19 December 2026 · Implemented components and dependencies

```mermaid
flowchart LR
    Client[Authenticated client] --> Chi
    Chi --> Guard[M01 identity guard]
    Guard --> Reports[M13 Go reports]
    Guard --> Activity[M07 engagement]
    Activity -->|same transaction| Daily[(Daily keys and audience)]
    Profiles[M02 profile edits] -->|local capture setting| Affiliation[(Affiliation changes)]
    Server[API monitor] --> Coverage[(Coverage intervals)]
    Reports --> Daily
    Reports --> Affiliation
    Reports --> Coverage
    Reports --> M05[Current primary credits]
    Reports --> Ledger[M07 event ledger]
    Reports --> Decisions[M08 decisions]
    Reports --> Official[M09 official revisions and allocations]
    Reports --> Awards[M10 active awards]
    Reports --> Jobs[(Export selections)]
    Reports --> CSV[Authorized CSV]
    Guard --> Panel[M13 provider handler]
    Panel --> Sync[M06 authorized observations]
    Worker[Scheduled Go worker] --> Cleanup[Retention and cancellation]
    Cleanup --> Daily
    Cleanup --> Jobs
    Cleanup --> Coverage
    Cleanup --> Affiliation
```

The M05–M10 edges represent SQL reads. Go imports for the report package are
identity, modules, httpapi, Chi and pgx alongside the standard library. The
server and worker compose the package. M07 has no Go dependency on M13.
The provider handler makes no network request. Next.js remains a future client.

```mermaid
sequenceDiagram
    participant A as Artist
    participant G as M01 guard
    participant R as M13
    participant P as PostgreSQL
    A->>G: POST export selection with mutation header
    G->>P: Authenticate and lock account
    G->>R: Pass transaction and owner ID
    R->>P: Resolve current scope, coverage and activity
    R->>R: Apply thresholds and check availability
    R->>P: Check rolling quota and insert selection
    G->>P: Commit
    G-->>A: 201 job ID and expiry
    A->>G: GET download with session
    G->>R: New owner transaction
    R->>P: Lock owned job and recheck live access
    alt expired, cancelled or no access
        G-->>A: Deny without CSV
    else authorized
        R->>P: Replay pinned windows with corrections
        R->>R: Suppress small cells and format CSV
        G->>P: Commit download count
        G-->>A: Private CSV after connection release
    end
```

See [report definitions and switches](../modules/analytics.md) and the
[storage model](../database/analytics.md).
