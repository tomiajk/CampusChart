# M07 fan engagement database

18 December 2026 · [Migration 009](../../apps/api/migrations/009_engagement.sql) · [Workflows](../architecture/engagement.md)

## Implemented relationships

The default schema is engagement. Solid lines reference identity.account. Dashed links represent target resolution and policy lookups. Target is a lowercase UUID string except for positive decimal genre IDs.

```mermaid
erDiagram
    IDENTITY_ACCOUNT ||--o{ RELATIONSHIP : maintains
    IDENTITY_ACCOUNT ||--o{ EVENT : generates
    IDENTITY_ACCOUNT ||--o{ DAILY : deduplicates
    IDENTITY_ACCOUNT ||--o{ HISTORY : owns
    IDENTITY_ACCOUNT ||--o| PREFERENCE : configures
    IDENTITY_ACCOUNT ||--o{ THROTTLE : consumes
    POLICY ||..o{ THROTTLE : limits
    TARGET |o..o{ RELATIONSHIP : resolves
    TARGET |o..o{ HISTORY : labels
    RELATIONSHIP {
        uuid actor PK,FK
        text action PK
        text kind PK
        text target PK
        timestamptz added_at
    }
    EVENT {
        bigint id PK
        uuid actor FK
        text action
        text kind
        text target
        boolean active
        boolean eligible
        uuid artist
        uuid institution
        text genre
        timestamptz occurred_at
    }
    DAILY {
        uuid actor PK,FK
        date day PK
        text action PK
        text kind PK
        text target PK
        timestamptz occurred_at
    }
    HISTORY {
        bigint id PK
        uuid actor FK
        text action
        text kind
        text target
        text provider
        timestamptz occurred_at
    }
```

## Dictionary and constraints

| Relation | Meaning |
|---|---|
| relationship | One active row per actor, action, kind and target. The check constraint permits only artist follow, like, favourite, mute and block, song like and save, and institution or genre follow. added_at is the latest actual addition. Indexed by audience and library date. |
| event | Append-only EngagementChanged records for actual relationship changes. The generated ID is a consumer replay key. Positive rows carry available artist, institution and primary genre snapshots. Eligible is preliminary and never a score. An undo identifies the original relationship by its key. |
| daily | First accepted view, share intent or outbound open for an actor and target on each Lagos calendar date. The key excludes the provider. No playback statistics. |
| history | Private view, outbound and search log. Target contains the query for a search. Only outbound items have a provider. Indexed for latest activity and retention. |
| preference | JSON object of explicit owner overrides. The API merges patches over enabled defaults. Hidden personal activity is never exposed to other accounts. |
| policy | One row per supported action with a positive per-minute limit. Follow, favourite, mute, block and outbound default to 30. Like, save, view and search default to 60. Share defaults to 20. |
| throttle | Actor and action primary key, minute bucket and attempts. Upsert resets one row at the next minute. Rejected transactions roll back. |
| target | View of active M02 artists, published M05 songs, active M03 institutions and genres. Carries owner, artist, display name, shareability, primary genre and campus visibility. Account IDs stay internal. |
| exclusion | Directional mute and bidirectional block projection for personalized consumers. Blocks retain private likes and remove follows in both directions. |
| annual | First positive per actor, action, kind, target and Lagos calendar year. Excludes mutes and blocks. Re-adding next year can count again. |
| acquisition | Earliest eligible artist follow, artist like, song like or save for each relationship across all years. M08 must also inspect subsequent events through the cutoff and apply final eligibility checks. |

## Retention and access

Relying on a shared polymorphic ID makes a conventional FK to four different tables impractical. M07 validates positive actions against the target view. A left join keeps archived songs and inactive artists removable in private collections. Final artist erasure triggers deletion of inbound artist relationships. Deleting the M01 account cascades through its private rows. Give the erasure role DELETE on engagement.relationship and access to the schema before enabling erasure.

History reads exclude records at least 2160 hours old. The cleanup worker deletes batches of 5000. A user can delete personal history separately. Daily deduplication, annual source events and rate limits survive history clearing. Their retention currently lasts until account erasure. Review retention before production, including future M08 and M10 consumers. Public counts are recomputed from authoritative relationships, with no independent counter table to reconcile.
