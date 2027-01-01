# Staging architecture

## Render staging · 31 December 2026

The [Blueprint](../../infrastructure/render.yaml) deploys the public read
profile separately from Compose. Render terminates HTTPS for both services.

```mermaid
flowchart LR
    Browser -->|HTTPS| Next
    Next -->|Anonymous GET and SSR over HTTPS| API
    API -->|Reader| DB[(PostgreSQL 17)]
    Bootstrap -->|Migration owner| DB
```

The web readiness route validates the chart directory. The API readiness
route checks the migration ledger. The optional staff worker is excluded.

## Phase 20.1 public deployment profile

The Compose services below are defined in the repository. The external
host, certificate and scheduler still require provisioning.

```mermaid
flowchart LR
    Browser --> Edge[External TLS and same-origin routing]
    Edge -->|Pages and assets| Web[Next.js production server]
    Edge -->|/v1 and /health| API[Go public reader]
    Web -->|Server rendering| API
    API -->|Read only| DB[(Isolated PostgreSQL 17)]
    Job[Deployment migration job] -->|Owner| DB
    Schedule[External scheduler] --> Worker[One staff heartbeat batch]
    Worker -->|Worker login| DB
```

## Phase 17 baseline

19 December 2026 · Profiles, institutions, music, provider links, engagement, charts, awards, discovery, notifications, artist analytics, moderation and staff administration

## Running components

```mermaid
flowchart LR
    Browser --> Prototype["HTML prototype with local fixtures"]
    Client["API client"] --> Server["Chi HTTP server and middleware"]
    Server --> Caps["GET /v1/capabilities"]
    Caps --> Public["Public startup allowlist"]
    Server --> Ready["GET /health/ready"]
    Ready -->|database enabled| Verify["Read-only migration and environment check"]
    Worker -->|before database work| Verify
    Verify --> DB
    Server --> Live["GET /health/live"]
    Server -->|badges.catalogue| Catalogue["GET /v1/badges"]
    Catalogue -->|reads definitions| DB[(PostgreSQL)]
    Scheduler["On-demand or scheduled invocation"] --> Worker["Go worker"]
    Bootstrap["One-time staff bootstrap"] --> DB
    Server --> Staff["M15 role and staff session guard"]
    Staff --> Identity
    Staff --> DB
    Worker -->|M15 health observation| DB
    Server --> Cases["M14 intake, review and appeals"]
    Cases --> Identity
    Cases --> DB
    Worker -->|M14 escalation and retention| DB
    Server --> Reports["M13 private reports and coverage"]
    Reports --> Identity
    Reports --> DB
    Worker -->|M13 analytics retention| DB
    Server --> Inbox["M12 inbox and preferences"]
    Inbox --> Identity
    Inbox --> DB
    Worker -->|M12 fan-out and retention| DB
    Worker -->|optional transactional mail| Sink["Staging mail sink"]
    Server --> Explore["M11 discovery"]
    Explore -->|private actions| Identity
    Explore -->|live public projections| DB
    Worker -->|discovery.cleanup| DB
    Worker --> Awards["M10 replay"]
    Awards --> DB
    Server --> History["M10 collections and review"]
    History --> Identity
    History --> DB
    Server --> Charts["M09 editions and archive"]
    Charts -->|staff authorization| Identity
    Charts -->|closed periods| Rank
    Charts --> DB
    Server --> Rank["M08 private ranking"]
    Rank --> Identity
    Rank --> DB
    Worker -->|simulate and expire runs| Rank
    Server --> Fan["M07 engagement and library"]
    Fan -->|private operations| Identity
    Fan -->|library, history and activity| DB
    Fan -->|public artwork for cards| R2
    Worker -->|history retention| DB
    Server --> Links["M06 links and grants"]
    Links -->|private operations| Identity
    Links -->|local approved destinations| DB
    Links -->|opt-in authorization and previews| YT["YouTube Data API and Google OAuth"]
    Worker -->|private sync and revocation| YT
    Worker -->|leases and consent| DB
    Server --> Music["M05 music catalogue"]
    Music -->|session and staff checks| Identity
    Music -->|release transactions and eligibility| DB
    Music -->|masters and derivatives| R2
    Worker -->|scheduled publication and draft expiry| DB
    Server --> Profiles["M02 profiles"]
    Server --> Directory["M03 institutions"]
    Profiles --> Directory
    Profiles -->|session checks| Identity
    Directory -->|protected mutations| Identity
    Profiles --> DB
    Directory --> DB
    Profiles -->|private derivatives| R2["Cloudflare R2"]
    Worker -->|due deletions| DB
    Worker -->|discarded objects| R2
    Server --> Identity["M01 identity"]
    Identity -->|transactions| DB
    Identity -->|optional OIDC| Google["Google"]
    Worker -->|identity.delivery leases| DB
    Worker -->|HTTPS with idempotency key| Gateway["Email and SMS gateway"]
    Deploy["Migration command"] -->|schema and history| DB
```

The prototype has no API connection. Next.js is planned as a separately
deployed client of the [REST contract](../../contracts/openapi.yaml).
Liveness does not check database availability.

## Go package dependencies

```mermaid
flowchart TD
    S["cmd/server"] --> A["internal/app"]
    W["cmd/worker"] --> A
    S --> C["internal/config"]
    W --> C
    A --> C
    C --> M["internal/modules"]
    A --> M
    A --> L["internal/platform/logging"]
    A --> Staff["internal/staff"]
    Staff --> I
    Staff --> H
    Staff --> M
    Staff --> P
    A --> Cases["internal/moderation"]
    Cases --> I
    Cases --> H
    Cases --> M
    Cases --> P
    A --> Analytics["internal/analytics"]
    Analytics --> I
    Analytics --> H
    Analytics --> M
    A --> Notify["internal/notifications"]
    Notify --> I
    Notify --> C
    Notify --> H
    Notify --> M
    Notify --> P
    A --> Explore["internal/discovery"]
    Explore --> M
    Explore --> I
    Explore --> H
    Explore --> P
    Explore --> Catalog["Embedded search, Explore and recommendation SQL"]
    A --> B["internal/badges"]
    A --> I["internal/identity"]
    A --> Charts["internal/charts"]
    Charts --> Rank
    Charts --> I
    Charts --> H
    Charts --> M
    Charts --> P
    A --> Rank["internal/ranking"]
    Rank --> I
    Rank --> H
    Rank --> M
    Rank --> P
    Rank --> D
    Rank --> Snapshot["embedded snapshot.sql"]
    A --> Fan["internal/engagement"]
    Fan --> I
    Fan --> H
    Fan --> P
    Fan --> M
    Fan --> Fonts["Go fonts and image processing"]
    A --> Links["internal/integrations"]
    F -->|profile URLs| Links
    Links --> I
    Links --> C
    Links --> D
    Links --> H
    Links --> P
    Links --> M
    Links --> Providers
    A --> Music["internal/music"]
    Music --> I
    Music --> M
    Music --> H
    Music --> P
    Music --> D
    A --> F["internal/profiles"]
    A --> N["internal/membership"]
    C --> Storage["internal/platform/storage"]
    Storage --> Sig["AWS SigV4"]
    F --> I
    F --> N
    F --> H
    F --> D
    F --> M
    F --> P
    N --> I
    N --> H
    N --> M
    N --> P
    I --> H
    I --> D
    I --> P
    I --> M
    I --> C
    I --> Providers["OIDC, OAuth2 and TOTP libraries"]
    A --> H["internal/httpapi"]
    B --> H
    B --> I
    B --> M
    H --> Chi["Chi router and response writer"]
    A --> P["pgxpool"]
    A --> D["internal/platform/database"]
    D --> P
    T["cmd/migrate"] --> D
    T --> L
    T --> R["migrations"]
    A -->|Verifier| R
    R --> D
    B --> P
    B --> SQL["Embedded award processing SQL"]
```

## Fan engagement

See [M07 dependencies and sequences](engagement.md) for library writes,
independent listening, retention and the [M08 snapshot and worker](ranking.md).

## Provider integrations

See [M06 dependencies and sequences](integrations.md) for recording claims,
conditional account authorization and consent withdrawal.

## Music catalogue

See [M05 dependencies and sequences](music.md) for artwork, credit consent, review and scheduled publication.

## Profiles and institutions

See [M02 and M03 workflows](profiles-membership.md) for edit concurrency,
visibility, membership periods, image handling and deletion. R2 is only
contacted when media is enabled. The storage adapter is injected by the app.

## Identity workflows

See the [M01 sequence diagrams](identity.md) for challenge delivery, session
rotation, Google and recovery. The gateway and Google are optional external
dependencies. No prototype screen has been connected to them.

## HTTP request lifecycle

```mermaid
sequenceDiagram
    participant C as Client
    participant H as HTTP middleware
    participant R as Chi router
    participant B as Catalogue handler
    participant DB as PostgreSQL
    C->>H: GET /v1/badges
    H->>R: Request ID and deadline
    alt Route disabled or unknown
        R-->>H: 404 not_found
    else Catalogue slots full
        R-->>H: 429 too_many_requests
    else Slot available
        R->>B: Acquire slot
        B->>DB: Query in code order with 3s deadline
        alt Read succeeds
            DB-->>B: Definitions
            B-->>R: 200 JSON array
        else Query fails
            B-->>R: 503 service_unavailable
        end
        R-->>H: Release slot
    end
    H-->>C: Response with X-Request-ID
    H->>H: Log route template, status and duration
```

Liveness and capability discovery bypass the catalogue limit and database.
The application passes enabled public names to the HTTP package and registers
the catalogue handler only when enabled. This keeps imports acyclic.
See [HTTP decisions](../decisions/003-http.md) and the [API contract](../../contracts/openapi.yaml).

## Server shutdown

```mermaid
sequenceDiagram
    participant OS
    participant App as internal/app
    participant HTTP as http.Server
    participant DB as Optional pool
    OS->>App: Interrupt or SIGTERM
    App->>HTTP: Shutdown with independent deadline
    HTTP->>HTTP: Stop accepting connections
    alt Handlers finish in time
        HTTP-->>App: Graceful completion
    else Deadline expires
        App->>HTTP: Force close connections
        HTTP-->>App: Serve returns
    end
    App->>DB: Close if opened
    App-->>OS: Exit 0 on success or 1 on failure
```

The worker runs one batch per invocation. A signal cancels its database
operation directly. See the [lifecycle decision](../decisions/001-process-lifecycle.md).

Both commands validate the capability allowlist at startup. Empty settings
leave only liveness on the server and cause the worker to exit without work.
The [module guide](../modules.md) describes the wider design. M04 is deferred.
[M10 replay](badges.md) consumes [M09 delivery v1](charts.md) independently of private simulations.
See the [schema](../database/badges.md) for the persistence boundary.
[M11 discovery](discovery.md) reads published results and shares M07 search preferences.
[M15 staff security and audit](staff.md) covers the shared guard and transactional outcomes.

[M14 moderation and appeal sequences](moderation.md) cover conflicts and reversible enforcement.

[M13 report and export sequences](analytics.md) describe scope checks, private reads and retention.

[M12 delivery](notifications.md) uses a separate optional queue from mandatory M01 email.

## Migration transaction

```mermaid
sequenceDiagram
    participant Tool as cmd/migrate
    participant Runner as migrations
    participant DB as PostgreSQL
    Tool->>Runner: Apply embedded plan
    Runner->>DB: Begin and acquire transaction advisory lock
    Runner->>DB: Initialize and verify ordered history
    alt History matches and SQL succeeds
        loop Each pending version
            Runner->>DB: Apply SQL and record checksum
        end
        Runner->>DB: Commit batch and release lock
    else History mismatch or SQL error
        Runner->>DB: Roll back batch and release lock
    end
```

The optional legacy baseline records version 001 after operator verification.
See the [database design](../database/schema.md) and [decision record](../decisions/002-database.md).

## Phase 17 deployment sequence

The [rehearsal](../guides/staging.md) runs only the public reader by default.
The optional worker uses a separate login and its own deadline.

```mermaid
sequenceDiagram
    participant M as Migration command
    participant DB as PostgreSQL
    participant P as Health checker
    participant API as Go API
    participant W as Scheduled worker
    M->>DB: Validate prefix and apply outstanding migrations atomically
    P->>API: GET /health/live
    API-->>P: 204
    P->>API: GET /health/ready
    opt Database required
        API->>DB: Verify complete history and configured staff environment
    end
    alt Compatible or database disabled
        API-->>P: 204
    else Mismatch or database failure including timeout
        API-->>P: 503 with request ID
    end
    W->>DB: Verify before starting database jobs
    alt Check succeeds
        W->>DB: Run enabled batch
    else Check fails or context cancelled
        W-->>W: Return error before processing
    end
```

## Phase 20.2 on Render

The public read diagram above describes Phase 20.1. The current interactive
profile uses [these module lists](../../infrastructure/demo.env).
The web and API are independently deployed. Worker batches share the API
instance to avoid a separate paid service. They stop when the instance sleeps.
A dedicated worker and R2 remain the intended durable deployment.

```mermaid
sequenceDiagram
    participant B as Browser
    participant W as Next.js
    participant A as Go API
    participant D as Staging PostgreSQL
    participant J as Go batch worker
    B->>W: POST /v1/auth/demo with origin and mutation header
    W->>A: Forward to fixed HTTPS API
    A->>D: Check staging label and quota, create new account and session
    A-->>W: Secure host-only cookies
    W-->>B: Set cookies on web origin
    B->>W: Profile or library update
    W->>A: Named cookies and mutation header
    A->>D: Authorize and commit domain change
    J->>D: Consume pending work and record heartbeat
```

### Verified media on Render

The verified launcher enables both media modules for both processes with
complete R2 settings. Only the API service holds storage credentials.
The worker runs inside that service while the instance is awake.

```mermaid
sequenceDiagram
    Browser->>Next: POST /v1/me/media or /v1/me/artwork
    Next->>API: Stream same-origin upload with session
    API->>API: Authorize, validate and process image
    API->>R2: Signed writes to private bucket
    API-->>Next: Return media ID after successful writes
    Next-->>Browser: Private response
    Worker->>Postgres: Identify discarded images and unreferenced artwork
    Worker->>R2: Delete eligible objects
    Worker->>Postgres: Record completion
```

### Verified onboarding and directory

```mermaid
sequenceDiagram
    Migration->>Accounts: Import campuses and retire SRU in one transaction
    Browser->>API: Verify email through web proxy
    Browser->>API: Search active institutions by name, initials or alias
    API-->>Browser: Matching institutions and next cursor
    alt Artist
        Browser->>API: Create artist with declared campus
    else Fan
        Browser->>API: Read selected campus highlights
        Browser->>API: Save profile and optional follows
    end
    Browser->>API: Reload saved profile through web proxy
```

## Verified media startup (20.8)

```mermaid
sequenceDiagram
    participant API
    participant R2
    participant Logs
    opt Verified media or artwork enabled
        API->>R2: Signed HEAD on private bucket (4 second timeout)
        R2-->>API: Status or timeout
        API->>Logs: Access confirmed or warning
    end
```

This runs asynchronously once per API process. Readiness and capability
discovery stay independent of the result. See [storage checks](../testing/phase-20-8.md).
