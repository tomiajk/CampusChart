# M07 fan library and activity

18 December 2026 · [ERD](../database/engagement.md) · [API](../../contracts/openapi.yaml)

## Running boundaries

```mermaid
flowchart LR
    Owner[Signed-in fan or artist] --> Guard[M01 session and CSRF guard]
    Guard --> Library[M07 library and private history]
    Guest[Public visitor] --> Public[Counts and share metadata]
    Guest --> Listen[M06 approved destinations]
    Public --> Cards[PNG renderer]
    Library --> Cards
    Cards -->|optional published artwork| R2[Private storage]
    Public --> DB[(PostgreSQL)]
    Library --> DB
    DB --> Sources[M02 profiles / M03 campuses / M05 catalogue / M06 links]
    Worker -->|engagement.cleanup| DB
    DB -->|acquisitions and events| Ranking[M08 simulation]
    DB -. future milestone evaluation .-> Awards[M10 awards]
    DB -. future alert preferences .-> Alerts[M12 notifications]
```

M07 reads existing badge awards for the recap. It does not issue awards. The recommendation endpoint selects recent clean releases from followed subjects. [M11](discovery.md) shares preferences and the five-query history while serving artist suggestions separately. No guest action writes a competitive event.

## Idempotent relationship writes

```mermaid
sequenceDiagram
    participant F as Fan device
    participant A as M01 guard
    participant G as M07
    participant D as PostgreSQL
    F->>A: PUT or DELETE with access cookie and mutation header
    A->>D: Lock account and revalidate session
    A->>G: Supply authenticated owner and transaction
    G->>D: Read current state for the actor and target
    alt Already in requested state
        G-->>A: No change
    else State changes
        G->>D: Check visibility, blocks, limits and quota
        G->>D: Mutate relationship and append EngagementChanged
        G-->>A: Return result
    end
    A->>D: Commit success or roll back failure
    A-->>F: Respond after transaction ends
```

The account lock serializes devices. For artist interactions a transaction-scoped advisory lock orders opposite directions of a pair. A block may need to write the peer's undo event. The peer key-share lock uses NOWAIT to avoid waiting in a cycle. A busy peer can produce 409. Retry the desired operation.

## Listening and history

```mermaid
sequenceDiagram
    participant L as Listener
    participant P as M06 public links
    participant X as External destination
    participant G as M07 private activity
    participant D as PostgreSQL
    L->>P: Retrieve approved options
    L->>X: Open chosen URL on user action
    opt Signed in and tracking enabled
        L->>G: Submit song and link IDs independently
        G->>D: Verify public mapping and credit exclusions
        G->>D: Insert eligible daily key on conflict do nothing
        opt Recent opens enabled
            G->>D: Record chosen provider in private history
        end
    end
```

The Next.js client must never wait for activity tracking to succeed before opening the link. Throttling or provider outages cannot change the M05 release or imply a stream. The HTML prototype remains separate.
