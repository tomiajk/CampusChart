# M05 release workflow

18 December 2026 · [Database](../database/music.md) · [API](../../contracts/openapi.yaml) · [Decision](../decisions/006-music.md)

## Implemented dependencies

```mermaid
flowchart LR
    Client --> Chi
    Chi -->|public| Read[Approved catalogue]
    Chi -->|private| M01[Session and CSRF guard]
    M01 --> Author[Music authoring]
    M01 --> Staff[Independent review]
    Author --> Art[Artwork processing]
    Art --> R2[(Private R2)]
    Read --> DB[(PostgreSQL)]
    Author --> DB
    Staff --> DB
    DB --> Profiles[M02 and M03 eligibility views]
    Worker -->|scheduled release| Publish[Publication transition]
    Staff -->|immediate release| Publish
    Publish --> DB
    Worker -->|draft warnings and expiry| DB
    Worker -->|unattached objects| R2
    DB -. future events .-> Notify[M12 notification delivery]
```

The browser prototype still runs independently. Future Next.js clients must keep owner and reviewer responses private. Provider requests and ranking jobs are absent from publication.

## Independent review and replacement

```mermaid
sequenceDiagram
    participant A as Artist
    participant G as Go API
    participant D as PostgreSQL
    participant S as Reviewer
    participant W as Worker
    A->>G: Save metadata with expected version
    G->>D: Lock song, insert revision and credits, advance head
    Note over G,D: Public reads still use the earlier approved revision
    A->>G: Submit after registered credits confirm
    G->>D: Check rights, quotas and consent, freeze submission
    S->>G: Decide with submission ID and version
    G->>D: Lock song and verify independence and freshness
    alt Rejected or changes requested
        G->>D: Save reason and retain public pointer
    else Approved for later
        G->>D: Commit review and due time
        W->>D: Claim due songs and recheck eligibility
        W->>D: Commit pointer, publication time and event
    else Approved now
        G->>D: Commit review, pointer, publication time and event
    end
```

The song lock serializes withdrawal, review and scheduling. A concurrent loser must reload after HTTP 409. Workers skip locked rows and retry on the next invocation. A cancelled schedule leaves the earlier publication intact.

## Artwork

```mermaid
sequenceDiagram
    participant A as Artist
    participant G as Go API
    participant D as PostgreSQL
    participant B as Private bucket
    A->>G: Send image bytes with session
    G->>D: Reserve ID and commit
    G->>G: Validate dimensions and decode
    G->>B: Upload original and five derivatives
    G->>D: Set ready after all writes succeed
    A->>G: Attach artwork ID to revision
    G->>D: Check owner and lock ready reference
    Note over G,B: Staff preview requires fresh proof. Public reads resolve published art only.
```

Network writes happen outside the account transaction. The cleanup worker marks abandoned reservations unavailable before deleting objects. Interrupted cleanup can repeat each deletion safely.
