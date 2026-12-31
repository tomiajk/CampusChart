# Provider connections and recording links

18 December 2026 · [Database](../database/integrations.md) · [HTTP](../../contracts/openapi.yaml)

## Implemented boundaries

```mermaid
flowchart LR
  A[Artist or staff] --> Guard[M01 session and mutation guard]
  Guard --> M[M06 links and accounts]
  P[M02 profiles] -->|artist URL policy| M
  M -->|eligible artist and approved song views| DB[(PostgreSQL)]
  L[Listener] --> Read[Public destinations]
  Read --> DB
  M -->|optional authorization and import| Y[Google OAuth and YouTube Data API]
  W[Worker] -->|lease and persist| DB
  W -->|optional observation and revocation| Y
  L -->|explicit user action| D[External listening destination]
  DB -. future notifications .-> N[M12]
```

Public requests use local views. The link parser has no network client. The prototype is independent and the future Next.js client must preserve cookie, no-store and mutation-header rules. No provider value enters chart processing.

## Manual approval

```mermaid
sequenceDiagram
    participant A as Artist
    participant G as Go API
    participant D as PostgreSQL
    participant R as Reviewer
    A->>G: Paste recording URL
    G->>D: Check song owner and save normalized preview
    G-->>A: Return destination and local song metadata
    A->>G: Confirm claim and declare permission
    G->>D: Move to pending
    R->>G: Decide with fresh proof and expected version
    G->>D: Lock song and claim, reject credited reviewers
    alt Confirmed
        G->>D: Reserve provider key and commit review together
    else Evidence or dispute
        G->>D: Keep destination hidden and record feedback
    end
    Note over G,D: M05 publication remains independent
```

## Opt-in YouTube path

```mermaid
sequenceDiagram
    participant A as Artist
    participant G as API
    participant D as PostgreSQL
    participant Y as YouTube and Google
    participant W as Worker
    A->>G: Start with fresh proof
    G->>D: Store state digest and sealed verifier
    G-->>A: Consent URL with PKCE challenge
    A->>Y: Authorize channel
    Y-->>A: Callback redirect
    A->>G: Callback with state and code
    G->>D: Consume once and commit
    G->>Y: Exchange code and verify selected channel
    G->>D: Recheck session and flow, store encrypted grant
    A->>G: Authorize observations for approved video
    G->>D: Create job
    W->>D: Lease due job
    W->>Y: Read video status, channel and counts
    W->>D: Check grant and lease before saving
    A->>G: Disconnect
    G->>D: Delete grant and observation, queue revocation
    W->>Y: Revoke with bounded retries
```

Denial consumes the flow. A provider outage after disconnect cannot restore local access. A link confirmed independently remains available unless its own review, release visibility or provider switch changes.
