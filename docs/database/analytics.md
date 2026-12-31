# M13 database design and ERD

19 December 2026 · PostgreSQL 17 · migrations 020–023

```mermaid
erDiagram
    ACCOUNT ||--o{ DAILY : acts
    ACCOUNT ||--o{ AFFILIATION : changes
    ACCOUNT ||--o{ EXPORT : requests
    SONG o|--o{ EXPORT : scopes
    ACCOUNT ||--o{ ENGAGEMENT_EVENT : performs
    ENGAGEMENT_EVENT ||--o| AUDIENCE : snapshots
    SONG ||--o{ CREDIT : versions
    CREDIT ||--o| ACCESS : qualifies
    MUSIC_ARTIST ||--o{ ACCESS : authorizes
    COVERAGE {
        timestamptz starts_at PK
        timestamptz ends_at
        text_array sources
    }
    DAILY {
        uuid target PK
        text kind PK
        date day PK
        text action PK
        uuid actor PK,FK
        text provider PK
        text surface
    }
    EXPORT {
        uuid id PK
        uuid account FK
        uuid song FK
        date anchor
        text period
        timestamptz created_at
        boolean cancelled
        int downloads
    }
    AFFILIATION {
        uuid account PK,FK
        timestamptz changed_at PK
        uuid institution
    }
    AUDIENCE {
        bigint event PK,FK
        uuid institution
    }
```

All new objects live in `analytics`. Access is a view. Its edges describe joins.
Daily targets are polymorphic artist or song UUIDs checked by M07. Institution
IDs preserve the recorded association. They are historical values without a
cascading catalogue dependency.

| Record | Meaning and constraints |
| --- | --- |
| coverage | Nonempty half-open UTC heartbeat interval. A text array lists enabled sources. The start key supports idempotent extension. A range union must cover the entire Lagos day. |
| daily | First qualified view, share intent or outbound open per composite key. Only outbound has a nonempty provider. A constrained immediate surface defaults to unknown. The day index supports expiry. |
| audience | Optional one-to-one positive M07 event snapshot. A present row with null institution means Unknown. A missing row prevents reporting that partition. |
| affiliation | Dated fan institution changes, including explicit clears. Read the latest change before the boundary. Dated artist membership takes priority. |
| access | Distinct active account, artist and canonical song triples from accepted primary credits on the published version. Archives remain eligible. |
| export | UUID job owned by one account. Null song selects overview. Anchor is the exclusive end date. Period is 7d, 28d or 12w. The account/time index supports quota checks. Cancellation is terminal. Downloads count authorized renderings. |

Account deletion cascades through the daily keys, fan changes, M07 event
snapshots and jobs. Jobs also cascade on physical song deletion. Credit,
publication, conversion, suspension and deletion triggers invalidate affected
jobs. Indexing M07 by subject and event time supports ordered replay.

The maintenance pass removes expired jobs after 24 hours, strips referral
detail by 90 days, removes audience snapshots at 90 days and expires coverage
after 24 months. Daily distinct keys retain the two completed 12-week windows,
the partial week and a prior week for exports crossing Monday. Fan changes
keep 176 days and a predecessor for opening state. M07 owns its original
ledger. No personal browsing history is read or extended. Run maintenance
even during collection pauses. See [operational limits](../modules/analytics.md).
