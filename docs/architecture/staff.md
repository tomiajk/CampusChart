# M15 staff authorization architecture

19 December 2026 · Deployed code paths and outstanding infrastructure

```mermaid
flowchart LR
    Deploy[Deployment operator] --> Bootstrap[Go staff-bootstrap command]
    Bootstrap --> DB[(PostgreSQL)]
    Browser[API client] --> Server[Chi API]
    Future[Planned Next.js staff workspace] -.-> Server
    Server --> Guard[M01 account session and CSRF checks]
    Guard -->|ordinary access| Public[Account use cases]
    Guard -->|staff and admin routes| Staff[M15 staff cookie, role and scope]
    Staff --> Governance[Grants, invitations and incidents]
    Staff --> Domains[Existing domain authorization and commands]
    Staff -->|recover one abandoned lease| Mail[M12 notification worker queue]
    Staff --> Audit[Required audit insert]
    Governance --> DB
    Domains --> DB
    Audit --> DB
    Server --> Config[Deployment switch observation]
    Config --> DB
    Worker[Scheduled worker] --> Heartbeat[Optional health observation]
    Heartbeat --> DB
    DB -. planned protected copy .-> Archive[Independent audit archive]
```

```mermaid
flowchart TD
    Server[internal/app] --> S[internal/staff]
    Bootstrap[cmd/staff-bootstrap] --> S
    S --> N[internal/notifications]
    S --> I[internal/identity]
    S --> H[internal/httpapi]
    S --> M[internal/modules]
    S --> D[internal/platform/database]
    S --> P[pgx and Chi]
    Server --> Domains[Existing Go domain packages]
    Domains --> I
```

The server injects a decorated `identity.Guard` into domain constructors.
Domains use the existing owner and optional confirmation callback. This
keeps the staff package independent of business implementations and avoids
an import cycle. The worker records health only when explicitly enabled.

```mermaid
sequenceDiagram
    participant Client
    participant Identity as M01
    participant Staff as M15
    participant DB as PostgreSQL
    participant Domain
    Client->>Identity: Account cookie and staff cookie
    Identity->>DB: Begin transaction and lock account
    Identity->>Staff: Authenticated account and parent session
    Staff->>DB: Check live role, scope, expiry and version
    alt Denied
        Staff->>DB: Append redacted denial
    else Authorized
        Staff->>DB: Create savepoint
        Staff->>Domain: Invoke trusted operation
        Domain->>DB: Check conflicts, target version and approvals
        alt Rejected
            Staff->>DB: Roll back to savepoint
        else Accepted
            Staff->>DB: Release savepoint
        end
        Staff->>DB: Append mandatory outcome
    end
    alt Audit failure
        Identity->>DB: Roll back transaction
        Identity-->>Client: 503
    else Durable outcome
        Identity->>DB: Commit
        Identity-->>Client: Response and optional staff cookie
    end
```

[ERD](../database/staff.md) · [Approval and bootstrap guide](../modules/staff.md) · [Decision](../decisions/016-staff.md)
