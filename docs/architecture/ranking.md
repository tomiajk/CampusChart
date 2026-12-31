# Phase 9 ranking architecture

```mermaid
flowchart LR
    App[internal/app] --> HTTP[M08 private handlers]
    HTTP --> Guard[M01 session and transaction]
    HTTP --> Snapshot[snapshot.sql]
    Snapshot --> Accounts[M01 and M02 status history]
    Snapshot --> Campus[M03 membership periods]
    Snapshot --> Releases[M05 approved revisions and credits]
    Snapshot --> Support[M07 acquisitions and events]
    Snapshot --> DB[(ranking schema)]
    Worker[cmd/worker] --> Job[M08 Process]
    Job --> Rules[Pure Go scoring]
    Job --> DB
    Worker --> Cleanup[M08 Cleanup]
    Cleanup --> DB
```

```mermaid
sequenceDiagram
    actor Staff
    participant API
    participant DB as PostgreSQL
    participant Worker
    Staff->>API: POST simulation with request ID
    API->>DB: Verify fresh staff and serialize request key
    alt Existing matching request
        DB-->>API: Original receipt
    else New request
        API->>DB: Read all inputs in one statement
        API->>DB: Store snapshot and digest, commit
    end
    API-->>Staff: Run ID and state
    Worker->>DB: Lock one queued row, skip locked rows
    alt Invalid evidence or digest
        Worker->>DB: Mark blocked and commit
    else Valid
        Worker->>DB: Store results and one completion event, commit
    end
    Staff->>API: GET results by kind and optional campus
    API-->>Staff: Private simulation page
```

One SQL statement gives all sources the same PostgreSQL snapshot. A watermark alone cannot reconstruct changed approvals or distinguish concurrent commits. A transaction-scoped job lock avoids a lease because scoring has no remote calls. Cancellation before commit leaves the queue retryable. Preview reads filter the stored national ordering before assigning local candidate positions. [M09](charts.md) calls the same scoring functions for independent official computations.
