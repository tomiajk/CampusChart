# M14 architecture and dependencies

19 December 2026 · Staging

```mermaid
flowchart LR
    Guest --> Rate[Keyed guest throttle]
    Rate --> Intake
    Client --> Guard[M01 session and mutation policy]
    Guard --> Intake[M14 intake]
    Guard --> Private[Receipts, responses and appeals]
    Guard --> Staff[Fresh staff session and queue grant]
    Staff --> Review[Conflict and version checks]
    Intake --> DB[(PostgreSQL cases)]
    Private --> DB
    Review --> DB
    DB --> M12[Generic M12 inbox notice]
    DB --> Restrictions[Active sanctions]
    Restrictions --> Profiles[M02 effective suspension]
    Restrictions --> Songs[M05 catalogue]
    Restrictions --> Links[M06 public links]
    DB --> Event[ModerationDecisionRecorded]
    Event -. planned consumers .-> Domains[M03, M05, M06, M08, M09 and M10 review]
    Worker --> Maintenance[Escalation and retention]
    Maintenance --> DB
```

The Go package imports identity, modules, httpapi, platform/database, Chi and
pgx. Domain lookups, visibility checks and notices use SQL. There is no Go
import from ranking or chart publication to moderation. Dashed edges represent
future automatic command consumption. Domain specialists use existing approval
workflows for corrections.

```mermaid
sequenceDiagram
    participant Fan
    participant API as M14 service
    participant DB as PostgreSQL
    participant Staff
    participant Owner
    participant Other as Independent reviewer
    Fan->>API: Report target
    API->>DB: Resolve revision, merge case and insert private receipt
    API-->>Fan: Receipt and own status URL
    Staff->>API: Triage, claim and investigate
    API->>DB: Lock case, verify scope and expected version
    Staff->>API: Propose suspension
    Other->>API: Approve current proposal
    API->>DB: Commit sanction, audit, event and optional M12 notice
    Owner->>API: Appeal original decision
    API->>DB: Verify party, deadline and uniqueness
    Note over API,DB: Enforcement continues through appeal
    Staff->>API: Try to claim own appeal
    API-->>Staff: 403
    Note over Other,API: A third eligible reviewer must decide after two-person approval
    API->>DB: Record outcome and release only overturned restrictions
```

See the [physical model](../database/moderation.md) and [decision record](../decisions/015-moderation.md).
