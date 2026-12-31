# M12 notification storage

19 December 2026 · PostgreSQL 17

Apply [016](../../apps/api/migrations/016_notifications.sql), [017](../../apps/api/migrations/017_notification_sources.sql), [018](../../apps/api/migrations/018_notification_dispatch.sql) and [019](../../apps/api/migrations/019_notification_context.sql) in order. M01 retains its existing encrypted delivery queue.

```mermaid
erDiagram
    IDENTITY_ACCOUNT ||--o{ PREFERENCE : versions
    IDENTITY_ACCOUNT ||--o{ LEGACY : mirrors
    IDENTITY_ACCOUNT ||--o{ NOTICE : owns
    IDENTITY_ACTIVITY ||..o| NOTICE : security
    OUTBOX ||..o| NOTICE : optional
    PREFERENCE o|..o{ NOTICE : evaluates
    NOTICE ||--o| MAIL : schedules
    MAIL ||--o{ ATTEMPT : records
    CHART_REVISION o|..o{ NOTICE : contextualizes
    NOTICE {
        bigint id PK
        uuid account FK
        text role
        text topic
        text source
        uuid target
        uuid revision
        bigint preference_version
        timestamptz created_at
        timestamptz read_at
        timestamptz archived_at
    }
    MAIL {
        bigint notice PK,FK
        uuid delivery_key UK
        text state
        timestamptz available_at
    }
    ATTEMPT {
        bigint notice PK,FK
        integer number PK
        text outcome
    }
```

Solid edges are foreign keys. Dotted edges represent evidence or projections. Source records can disappear or change visibility without deleting an existing inbox item.

| Object in notifications | Meaning and constraints |
|---|---|
| startup | One true singleton with a deployment timestamp. Existing pre-migration events cannot trigger an optional backlog. |
| preference | Account and increasing version key, complete settings JSON and change time. Version zero means defaults. Keep prior versions for event-time decisions. |
| legacy | Timestamped M07 release, achievement and institution-chart choices. No queries or activity data are copied. |
| candidate, public_milestone, outbox | Views over committed activations, profile changes, releases, credits, connections, authorized editions and awards. Public milestones require current display eligibility. |
| notice | Unique account, role, topic and source. Additional account/source uniqueness for editions across role changes. Template version, priority 1–5, typed target, group, source time, expiry and creation time. Hidden receipts preserve suppression. Security is shared and cannot be archived. |
| chart_context | Artist placement and adjacent gain through the current authorized revision. A correction flag distinguishes superseded evidence. |
| mail | At most one job per notice. UUID delivery key, optional summary bundle, queue state, lease or due time, bounded attempt count, finish time and provider reference. No stored email body or contact. |
| attempt | One row per job and attempt number 1–6. Unknown, accepted, transient or permanent outcome. Unknown includes interrupted calls. |

The inbox index serves descending ID pages. Ready jobs use a partial due-time index. Account deletion cascades to settings, notices, mail and attempts. Reads enforce 90 days independently of cleanup. Scheduled cleanup removes up to 5,000 old notices, deletes diagnostics older than 30 days and clears old provider references. Source and identity audit retention remain separate.

Provision M01 writers for the security trigger and M07 preference writers for the legacy projection. M12 needs schema usage, source reads, account row locks, notice and preference sequence access, inbox writes and separate worker queue and cleanup privileges. Restrict direct reads of settings, recipient mappings and contact data.
