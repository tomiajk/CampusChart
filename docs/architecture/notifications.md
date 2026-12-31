# Phase 13 · Notification delivery

```mermaid
flowchart LR
    Client --> API[M12 private Chi handlers]
    API --> Guard[M01 owner and session transaction]
    Guard --> Inbox[(Role inbox and preference history)]
    Security[M01 account security] --> Audit[(Identity activity)]
    Audit -->|security trigger| Inbox
    Security --> Auth[(Encrypted identity queue)]
    Auth --> Gateway[M01 gateway]
    Profiles[M02 account and profile events] --> Outbox[Committed source views]
    Music[M05 releases and credits] --> Outbox
    Links[M06 integration events] --> Outbox
    Charts[M09 authorized revisions] --> Outbox
    Awards[M10 award events] --> Outbox
    Fan[M07 relationships and exclusions] --> Outbox
    Outbox --> Job[M12 recipient worker]
    Job --> Inbox
    Job --> Queue[(Optional mail and attempts)]
    Queue --> Send[M12 email worker]
    Send --> Sink[HTTPS staging sink]
```

```mermaid
sequenceDiagram
    participant Source as Domain module
    participant DB as PostgreSQL
    participant Worker as Recipient worker
    participant Mail as Optional email worker
    participant Sink as Staging mail sink
    Source->>DB: Commit change and source evidence
    Worker->>DB: Lock up to 250 candidate rows by account, skip contention
    Worker->>DB: Read event-time preferences and later vetoes
    Worker->>DB: Commit unique receipts and eligible mail together
    Mail->>DB: Recheck access, current contact, preferences and expiry
    alt Invalid or muted
        Mail->>DB: Cancel
    else Quiet hours
        Mail->>DB: Reschedule in local time
    else Eligible
        Mail->>DB: Commit 30-second lease and attempt
        Mail->>Sink: Generic template with stable idempotency key
        Sink-->>Mail: Result and optional reference
        Mail->>DB: Record outcome only for this lease attempt
    end
```

The identity guard locks the account before inbox mutations. The list returns a decimal high-water ID. Mark-all requires that cutoff and role, keeping newer notices unread. Opening updates read state and resolves a typed destination in one transaction. The counts stream sends one authenticated snapshot and asks EventSource to reconnect after 15 seconds. The connection holds no database lock while waiting for another update.

M09 and M10 can commit with ordinary delivery stopped. Group keys allow the client to bundle related items without changing individual read state. M12 creates no ranking inputs.
