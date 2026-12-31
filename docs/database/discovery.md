# M11 database design

[Migration 015](../../apps/api/migrations/015_discovery.sql) uses PostgreSQL 17 with unaccent and pg_trgm. Provision both extensions before deploying with a restricted migration role. Public data is projected from approved source rows at read time.

```mermaid
erDiagram
    IDENTITY_ACCOUNT ||--o{ ENGAGEMENT_HISTORY : owns
    IDENTITY_ACCOUNT ||--o| ENGAGEMENT_PREFERENCE : controls
    IDENTITY_ACCOUNT ||--o{ DISMISSAL : hides
    PROFILES_ARTIST ||--o{ DISMISSAL : target
    IDENTITY_ACCOUNT ||--o{ SELECTION : chooses
    DOCUMENT ||..o{ SELECTION : identifies
    DOCUMENT ||..o{ PICK : identifies
    MUSIC_CATALOGUE ||..o| SONG : projects
    SONG o|..o| DOCUMENT : searchable
    MUSIC_ARTIST o|..o| DOCUMENT : searchable
    INSTITUTION o|..o| DOCUMENT : searchable
    CHART_PLACEMENT ||..o| LEADER : projects
    SELECTION {
        uuid actor PK,FK
        text kind PK
        uuid target PK
        timestamptz selected_at
        boolean quarantined
    }
    PICK {
        uuid id PK
        text kind
        uuid target
        uuid author
        uuid reviewer
        timestamptz approved_at
    }
```

Solid lines represent foreign keys. Dotted lines represent views or polymorphic references that may become invisible. The public response always rechecks visibility.

| Object | Data and constraints |
|---|---|
| discovery.song | Canonical published UUID and current approved title, explicit flag, revision, visible credits, primary artist and institution arrays, managed genre and language IDs. First publication and original release day survive edits. |
| discovery.document | Artist, song or institution key, searchable name and public aliases. Never includes account or private legal names. |
| discovery.leader | Latest authorized revision per series, current position, win count and nullable gain from the immediately preceding calendar period. |
| engagement.history | Existing account-owned rows. Migration removes duplicate and excess searches, retaining the newest five normalized terms. An insert trigger maintains that limit. Cleanup and reads apply the M07 90-day window. |
| discovery.dismissal | Actor and artist key, expires after 720 hours. Account or artist deletion cascades. |
| discovery.selection | One actor, kind and entity key with a rolling timestamp and quarantine bit. No query text. Account deletion cascades. Selection time index supports cleanup. |
| discovery.pick | UUID, public target, author, required reason of 1–500 characters, start and exclusive end up to 168 hours apart. One independent reviewer and approval time. Staff identifiers remain private. |

M11 adds expression GIN indexes on normalized usernames, titles and institution names. Rebuild them with REINDEX if the pinned accent dictionary or normalization changes. The existing full-text indexes remain. The combined relevance query can still scan the live projection. Inspect execution plans before scaling.

Give public reads access to the projections and relevant public sources. Private operations require M01 and M07 access plus dismissal, selection and pick writes. History writers need delete permission for trimming. Cleanup needs selection and dismissal reads and deletes. Restrict review reasons and private activity.
