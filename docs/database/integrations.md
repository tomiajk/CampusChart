# M06 provider data

18 December 2026 · [007](../../apps/api/migrations/007_integrations.sql) and [008](../../apps/api/migrations/008_provider_sync.sql) · [Workflow](../architecture/integrations.md)

## Implemented ERD

The default schema below is integrations. Solid lines are foreign keys. Dotted lines are application associations. No grant is required to create a claim.

```mermaid
erDiagram
    MUSIC_SONG ||--o{ CLAIM : receives
    MUSIC_SONG ||--o{ RECORDING : reserves
    RECORDING |o..o{ CLAIM : matches
    CLAIM ||--o{ REVIEW : accumulates
    CLAIM ||--o{ REPORT : receives
    PROFILES_ARTIST ||--o| FLOW : initiates
    PROFILES_ARTIST ||--o{ CONNECTION : authorizes
    CONNECTION ||--o{ SYNC : permits
    CLAIM ||--o| SYNC : selects
    PROFILES_ARTIST |o..o{ EVENT : concerns
    PROFILES_ARTIST |o..o{ REVOCATION : requests
    CLAIM {
        uuid id PK
        uuid song FK
        text provider
        text recording
        text state
        int version
        boolean preferred
    }
    RECORDING {
        text provider PK
        text recording PK
        uuid song FK
    }
    CONNECTION {
        uuid id PK
        uuid artist FK
        text provider
        text external_id
        bytea credential
        timestamptz expires
    }
    SYNC {
        uuid claim PK,FK
        uuid connection FK
        uuid lease
        timestamptz due
        timestamptz attempted_at
        timestamptz succeeded_at
    }
```

## Dictionary

| Relation | Meaning and invariants |
|---|---|
| claim | UUID, M05 song, provider and recording key, canonical URL, state and version. created_at starts a 15-minute preview. declared_at records artist confirmation. evidence is private. Partial indexes protect active claims and one confirmed preferred destination per song. |
| recording | Unique provider and recording pair assigned to one song on approval. Removal retains this reservation for the lifetime of the song. A withdrawn unapproved claim cannot block another song. |
| review | Claim and pre-decision version identify the decision. Reviewer account UUID, outcome, reason and decided_at preserve the trail. |
| report | One row per claim and reporter account UUID. Category, reported_at and optional resolved_at support reopening without public reporter details. |
| public_link | View joining confirmed claims and matching reservations to music.catalogue. Both the approval and M05 publication must be current. |
| flow | SHA-256 state digest PK, unique artist, requested channel, ten-minute expiry and encrypted verifier. A consumed verifier is empty until successful finalization or cleanup. |
| connection | UUID, artist, unique provider and external channel ID, one primary per provider and artist, granted scope, encrypted token, access expiry and connected_at. M01 locks the account while enforcing three grants. |
| sync | One explicit video consent per claim. authorized_at, last_manual, due, lease UUID, failures, status and separate attempt/success times control retry. Latest views, likes and comments are nullable numeric(20,0) values. No time series or composite total. |
| revocation | Former connection UUID, artist UUID, encrypted revocation payload, created_at, due and attempts. Independent of the deleted identity so cleanup can finish. |
| event | Generated bigint ID, artist UUID, optional subject UUID, kind and occurred_at. Historical identifiers have no cascading account dependency. |

M02 still owns `details.streaming_links` and its privacy toggle. Each key names one provider. Profile projection reapplies the M06 policy to legacy rows.

## Transactions and retention

An artist conversion or deletion request deletes flows and connections. Deleting a connection queues revocation and cascades to jobs and observations. Reauthorization clears previous analytics consent. A claim leaving confirmed state cancels its job. Unsubmitted M05 draft deletion cascades to that draft's claims and reviews. Release archival only suppresses public reads and polling.

Apply both migrations before using the new server. Triggers run under the invoking role. Grant the identity and profile mutation roles schema usage and the flow/connection delete, revocation insert, event insert and sequence privileges needed for cleanup. Give integration workers only their required tables and M05 visibility views. Keep chart roles outside this schema. Secrets belong only in server and maintenance environments. See [operations and retention](../modules/integrations.md).
