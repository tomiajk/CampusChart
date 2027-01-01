# M02 and M03 · Workflows

[System architecture](staging.md) · [ERD](../database/profiles-membership.md) ·
[API contract](../../contracts/openapi.yaml)

## Edit and publication

```mermaid
sequenceDiagram
    participant C as Client
    participant A as M01 guard
    participant P as Profiles
    participant M as Membership
    participant DB as PostgreSQL
    C->>A: PATCH profile with version and changed fields
    A->>DB: Authenticate, lock account and check pending deletion
    A->>P: Verified owner and transaction
    P->>DB: Lock owner and compare shared version
    alt Stale version
        P-->>A: Reject
        A-->>C: 409 after rollback
    else Current version
        opt Institution selection
            P->>M: Check active institution
            M->>DB: Lock selection against retirement
        end
        P->>DB: Validate name, merge fields, persist privacy and event
        A->>DB: Commit
        A-->>C: Updated private profile and version
    end
    C->>P: GET public artist by name or UUID
    P->>DB: Read visible profile and privacy in one snapshot
    P-->>C: Allowed fields, temporary redirect or 404
```

## Institution transfer

```mermaid
flowchart TD
    A[Authenticated artist and current version] --> B{Active new institution?}
    B -->|No| F[Reject without changes]
    B -->|Yes| C{90 days elapsed?}
    C -->|No| F
    C -->|Yes| D[Close old interval and open new interval at same instant]
    D --> E[Clear department, advance version and emit MembershipChanged]
    E --> G[Commit together]
    G --> H[Current profile uses new institution]
    G --> I[Period lookup uses the interval at period start]
```

## Image publication

```mermaid
stateDiagram-v2
    [*] --> Pending: reserve ID
    Pending --> Uploaded: decode, crop, re-encode and store
    Uploaded --> Approved: staff review of artist image
    Uploaded --> Active: owner attaches private fan image
    Approved --> Active: owner attaches public image
    Active --> Discard: replacement or account erasure
    Pending --> Discard: abandoned
    Uploaded --> Discard: cancelled or expired
    Approved --> Discard: cancelled or expired
    Discard --> [*]: worker deletes R2 object and row
```

Uploaded denotes a pending row with uploaded_at set. Publication checks the
owner, media kind, approval and version together. A public GET also checks
the current artist state. A stored object never supplies public access by itself.

## Account deletion

```mermaid
sequenceDiagram
    participant Owner
    participant API
    participant DB as PostgreSQL
    participant W as Cleanup worker
    participant R2
    Owner->>API: DELETE /v1/me after fresh proof
    API->>DB: Schedule deletion, revoke sessions and record event
    API-->>Owner: 202 and immediate public hiding
    alt Restore before 30 days
        Owner->>API: Sign in, reauthenticate and POST /v1/me/restore
        API->>DB: Lock owner and cancel pending request
    else Due for erasure
        W->>DB: Lock owner and recheck deadline
        W->>DB: Discard media, erase credentials and profiles, retain cleanup IDs
        opt Media worker enabled
            W->>R2: Delete discarded derivatives
            W->>DB: Mark media completion
        end
    end
```

## Phase 20.7 • Artist identity

```mermaid
sequenceDiagram
    Artist->>API: Request verification of own active profile
    API->>DB: Lock profile, record request, increment version and append event
    Reviewer->>API: Read pending queue and load current artist version
    Reviewer->>API: Verify or decline with version and reference
    API->>DB: Commit decision, profile event and staff audit
    Artist->>API: Read status or resubmit after decline
    MusicReviewer->>API: Load frozen submission and separate public artist profile
``

Public badge lookup failures do not substitute a negative decision.
