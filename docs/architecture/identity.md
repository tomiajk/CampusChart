# M01 · Identity workflows

[Application architecture](staging.md) · [Database](../database/identity.md) ·
[Client guide](../modules/identity.md)

## Email confirmation and device admission

```mermaid
sequenceDiagram
    participant Browser
    participant API
    participant PG as PostgreSQL
    participant Worker
    participant Gateway
    Browser->>API: POST /v1/auth/challenges
    API->>PG: Lock target, enforce limits, save challenge and encrypted delivery
    API-->>Browser: 202 challenge_id
    Worker->>PG: Lease one eligible delivery
    Worker->>Gateway: Send with stable delivery ID
    Gateway-->>Browser: Email or SMS
    Browser->>API: POST /v1/auth/verify
    API->>PG: Lock challenge and check purpose, attempts and expiry
    alt Invalid code
        API->>PG: Commit failed attempt and activity
        API-->>Browser: 401
    else Valid login
        API->>PG: Consume proof, create account and activation once if new
        opt Enrolled second factor
            API-->>Browser: 202 factor proof
            Browser->>API: POST /v1/auth/continue with factor
        end
        opt Five devices already active
            API-->>Browser: 409 device_limit with choices and proof
            Browser->>API: Continue with chosen owned session
            API->>PG: Revoke chosen device
        end
        API->>PG: Commit session digests, audit and security alert
        API-->>Browser: 200 IDs and two secure cookies
    end
```

## Google sign-in and linking

```mermaid
sequenceDiagram
    participant Client
    participant API
    participant Google
    participant PG as PostgreSQL
    Client->>API: Start login or freshly authenticated link
    API-->>Client: Authorization URL and sealed state cookie
    Client->>Google: Authorize openid and email with PKCE
    Google-->>Client: Redirect with code and state
    Client->>API: GET callback with state cookie
    API->>Google: Exchange code using verifier and obtain signing keys
    API->>API: Verify signature, issuer, audience, expiry and nonce
    API->>PG: Resolve issuer and subject
    alt Explicit fresh link to matching owner
        API->>PG: Insert unique link and queue alert
    else Existing binding or trusted new signup
        API->>PG: Use normal factor and device admission
    else Matching email alone or untrusted email
        API-->>Client: Require existing account proof or email verification
    end
```

## Rotation, recovery and revocation

```mermaid
flowchart TD
    A[Refresh cookie] --> B[Find and lock owner]
    B --> C{Digest current and session live?}
    C -->|Yes| D[Rotate both digests and update last use]
    C -->|No| E[401]
    D --> F[Commit before sending new cookies]
    G[Recovery] --> H{Reachable verified contact?}
    H -->|Email| I[Verify code and enrolled factor]
    H -->|Phone| J[Verify phone code and enrolled factor]
    J --> K[Verify replacement email before switching]
    H -->|Neither| L[Queue manual review without access]
    I --> M[Invalidate generation and revoke all old sessions]
    K --> M
    M --> N[Queue alerts and admit new session]
    O[Remote logout] --> P[Revoke only an owned session]
    P --> Q[Reject next access and refresh]
```
