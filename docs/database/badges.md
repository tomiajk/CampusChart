# Phase 11 · Award history

[001](../../apps/api/migrations/001_badges.sql) established the ledger. [013](../../apps/api/migrations/013_award_history.sql) preserves IDs and introduces versioned rules and [014](../../apps/api/migrations/014_badge_controls.sql) adds pins, review and erasure controls. Dotted edges indicate logical evidence.

```mermaid
erDiagram
    DEFINITION ||--|{ RULE_VERSION : versions
    RULE_VERSION ||--o{ AWARD : qualifies
    PLACEMENT o|..o{ AWARD : legacy
    CHART_REVISION o|--o{ AWARD : supports
    ACCOUNT o|--o{ AWARD : fan
    ACCOUNT ||--o{ PROGRESS : owns
    DEFINITION ||--o{ PROGRESS : measures
    AWARD ||--o| PIN : features
    ARTIST ||--o{ PIN : chooses
    AWARD ||--o{ EVENT : records
    AWARD ||--o{ REVIEW : resolves
    AWARD {
        bigint id PK
        text code FK
        int version FK
        uuid subject_id
        uuid institution_id
        text token
        uuid revision FK
        timestamptz earned_at
        timestamptz revoked_at
    }
```

| badges object | Meaning and constraints |
|---|---|
| definition | Stable code, unique catalogue number, recipient, cadence, title, rule, repeatability and pause flag. |
| rule_version | Immutable code and version key, description and prospective effective_from. Version 1 starts at migration 013. |
| placement | Legacy edition and subject key. campus_id became institution_id. Prior position, streak and processed_at support the original 250-row batch. |
| award | Bigint ID, subject type and UUID, cadence, code, version, source, institution, token, edition, revision, position, earned_at and granted_at. An active row has no revocation date or reason. Manual holds retain reviewer and reason. |
| collection | Active counts and first and latest earned dates per subject, code and institution. |
| event | Transactional history of grants, corrections, revocations and restorations. Stores edition, revision, position, earned time, reviewer and reason. A partial unique index permits one BadgeEarned per ID. Existing legacy history is not reannounced. |
| progress | Private account and code key with current count and threshold for observed lifetime actions. |
| pin | Artist and slot key, slot 1–3, unique award. Revocation removes pins. |
| review | Staff decision, reviewer, required reason, timestamp and award reference. |

Uniqueness covers subject UUID, code, historical institution and token. PostgreSQL treats null scope values as equal. Tokens identify editions, single milestones, songs, supported artists, years or four-week endpoints. Revision IDs are evidence and never multiply a win.

M07 records fan_eligible separately for favourites. Account erasure removes fan awards, events, reviews and progress. New fan rows use a generated account foreign key to protect against concurrent deletion. Keep staff reasons private and agree retention for the audit trail before production.
