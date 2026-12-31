# M14 database design and ERD

19 December 2026 · PostgreSQL 17 · migrations 024–027

```mermaid
erDiagram
    ACCOUNT ||--o{ GRANT_SCOPE : authorizes
    ACCOUNT o|--o{ REPORT : submits
    TICKET ||--o{ REPORT : merges
    TICKET ||--o{ PARTY : affects
    ACCOUNT ||--o{ PARTY : receives
    TICKET ||--o{ HISTORY : records
    TICKET ||--o{ ACCESS_LOG : audits
    TICKET ||--o{ ESCALATION : requires
    TICKET ||--o{ RESPONSE : receives
    ACCOUNT ||--o{ RESPONSE : writes
    TICKET ||--o{ DECISION : versions
    DECISION ||--o| ORIGIN : references
    DECISION ||--o| APPEAL : challenged
    DECISION o|--o| APPEAL : resolves
    DECISION ||--o| SANCTION : enforces
    DECISION ||--o| EVENT : emits
    TICKET {
        uuid id PK
        text kind
        text target
        text revision
        text category
        bigint version
        uuid assigned
        timestamptz due
        timestamptz finalized
    }
    DECISION {
        uuid id PK
        uuid ticket FK
        bigint version
        uuid reviewer
        uuid approver
        timestamptz issued
        timestamptz appeal_until
    }
    THROTTLE {
        bytea digest
        timestamptz created_at
    }
```

All new tables are in `moderation`. Polymorphic targets use text for UUIDs,
numeric awards and external locations. The service resolves the revision
and responsible accounts. Actor UUIDs in staff history are audit references.

| Relation | Keys, constraints and purpose |
| --- | --- |
| ticket | Generated UUID. A partial unique index merges open intake by kind, target, revision and category. Appeal tracks are separate. Priority 1–4, queue, state, assignment, positive version, triage/action/current due dates, finalization and paired retention hold fields. |
| report | Independent UUID receipt with nullable reporter, explanation up to 2,000 characters, contact, reference, rights JSON and creation time. Owner/time and ticket indexes. |
| throttle | Indexed keyed digest and timestamp for guest budgets. No case foreign key or raw address. |
| party | Ticket/account primary key for affected parties. Identity deletion cascades. |
| response | Ticket/version/account primary key ensures one response per participant per request. Text and optional private reference. |
| grant_scope | Account/queue primary key. Requires a separate M01 staff check. The allowed view excludes involved parties and previous decision makers. |
| history | Ticket/version primary key. Actor, state, private rationale, due time and timestamp. |
| access_log | Restricted detail reads record ticket, account and time. |
| decision | UUID and unique ticket/version. Reviewer and distinct approver, remedy, reason, 0/24/168/720 hours, issue time and nullable appeal cutoff. Proposals have no issue time. |
| origin | One-to-one external decision reference. Unique source/resource/revision/affected account. |
| appeal | UUID, unique original decision, nullable appellant, explanation, reference, submission time and unique nullable outcome decision. |
| sanction | One per enforcing decision, target kind and identifier, review and release times. Partial index covers active restrictions. Restrict deletion of referenced decisions. |
| event | Decision UUID doubles as idempotency key. Event type, target domain, creation and processing times. |
| escalation | Ticket/version/reason key deduplicates overdue, reminder and restriction review flags. |

`profiles.owner.administrative_suspend` preserves an independent administrative
restriction. A trigger calculates effective suspension on administrative writes
and sanction changes initiated by M14. `music.catalogue` and
`integrations.public_link` filter active holds. M12 allows the moderation
destination. Changes leave official placements, ownership and awards intact.

The worker clears guest digests after one hour. After 90 days from finalization
it removes responses and clears report and appeal evidence, contact, participant
links and location text. Minimal decisions, history and role links expire at 24
months subject to holds and active sanctions. Never put raw evidence or secrets
in long-lived staff rationales. A retention hold requires an expiry and reason.
[Workflow and limits](../modules/moderation.md).
