# M05 music database

18 December 2026 · PostgreSQL 17 · [005](../../apps/api/migrations/005_music.sql) and [006](../../apps/api/migrations/006_music_lifecycle.sql)

## Implemented relationships

```mermaid
erDiagram
    SONG ||--|{ REVISION : contains
    SONG ||--|| REVISION : selects_head
    SONG |o--o| REVISION : publishes
    REVISION ||--|{ CREDIT : orders
    ARTWORK |o--o{ REVISION : illustrates
    REVISION ||--o{ SUBMISSION : freezes
    SUBMISSION ||--o| REVIEW : receives
    SONG |o..o{ EVENT : identifies
    PROFILES_ARTIST |o..o{ SONG : owns
    PROFILES_ARTIST |o..o{ CREDIT : confirms
    PROFILES_ARTIST |o..o{ ARTWORK : uploads
    PROFILES_ARTIST |o..o| QUOTA : overrides
    TERM }o..o{ REVISION : classifies
    SONG {
        uuid id PK
        uuid artist
        uuid request_id
        bigint version
        integer head FK
        integer published FK
        boolean archived
    }
    REVISION {
        uuid song PK,FK
        integer num PK
        jsonb metadata
        uuid artwork FK
    }
    CREDIT {
        uuid song PK,FK
        integer num PK,FK
        integer position PK
        uuid artist
        text role
        boolean accepted
    }
    SUBMISSION {
        uuid id PK
        uuid song FK
        integer num FK
        text state
        timestamptz publish_at
    }
    REVIEW {
        uuid submission PK,FK
        uuid reviewer
        text decision
    }
```

All tables except profiles.artist are in music. Dashed associations are logical references checked in the application or resolved by views. Identity erasure can remove a profile without cascading through release history. A song has exactly one head and at most one published revision. Both pointers include the song ID. Deferring the head constraint until commit allows inserting a song and its first revision together.

## Data dictionary

| Table | Data and constraints |
|---|---|
| term | Integer ID, kind (genre or language), name unique per kind and retired flag. 41 genres and 17 languages initially. IDs are stored in ordered JSON arrays and validated on save. |
| song | Stable UUID, owning artist UUID and unique per-artist request UUID. Version increases on each transition. Head and nullable published are revision numbers. Archived controls discovery. created_at, updated_at and nullable warned_at use database time. |
| revision | Positive num per song, created_at, metadata snapshot and optional artwork reference. See [SongMetadata](../../contracts/openapi.yaml) for limits. GIN indexes simple title search. Private copyright and public metadata share a snapshot. Only allowlisted fields leave the public API. |
| artwork | UUID, artist, created_at and ready flag. The ID names a private original and five JPEG derivatives. A share lock during attachment prevents cleanup racing an edit. |
| credit | Position zero is the owner. Each row has a role and exactly one of artist UUID or name. Registered artists are unique per revision. Null accepted means unanswered until expires, 336 hours after creation. |
| submission | UUID, song and revision, declaration version and submitted_at acceptance time. State, scheduled publish_at and actual published_at are distinct. Partial unique indexes enforce one pending submission per song and one publication per revision. |
| review | One immutable decision per submission with reviewer account UUID, decided_at and reason. Approval alone may omit an explanation. |
| event | Generated bigint ID, song, version, optional actor account, kind and occurred_at. Unique song and version prevent duplicate event insertion. No downstream delivery is running. |
| quota | Optional artist UUID primary key and positive drafts, daily and pending overrides. Defaults are 50, 10 and 10. |

## Views, lifecycle and access

- `music.artist` resolves an active artist and current, non-retired campus. Suspension and pending erasure exclude the account.
- `music.catalogue` selects the published revision of each visible song. `music.campus` deduplicates confirmed primary campuses. Historical chart attribution still needs M03 membership at the scoring boundary in M08.
- Conversion or final artist deletion triggers `music.archive_artist` in the same transaction. Give those roles the necessary music schema usage, song and submission read/update, event insert and sequence privileges before enabling conversion or erasure.
- Submitted history survives account removal, including metadata, declared rights and referenced artwork. Resolve retention and erasure of contributor names and rights evidence before production. Only never-submitted drafts cascade on draft deletion. Unreferenced artwork becomes reclaimable after 24 hours.

Collections, provider recordings, chart snapshots, dispute cases and duplicate merges have no tables in these migrations.
