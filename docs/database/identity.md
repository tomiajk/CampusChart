# M01 · Identity data model

18 December 2026 · [Migration 002](../../apps/api/migrations/002_identity.sql)
adds eleven relations to the identity schema. See the [database overview](schema.md)
for deployment and other schemas.

```mermaid
erDiagram
    account ||--o| deletion : schedules
    account |o--o{ delivery : owns
    account ||--o| google : links
    deletion {
        uuid account_id PK, FK
        timestamptz requested_at
        timestamptz due_at
    }
    account ||--o{ session : owns
    account |o--o{ challenge : verifies
    account ||--o{ proof : authorizes
    session |o--o{ challenge : scopes
    session |o--o{ proof : scopes
    account ||--o{ backup : holds
    account |o--o{ activity : records
    account ||--o| activation : emits
    challenge |o--o{ delivery : queues

    account {
        uuid id PK
        text email UK
        timestamptz email_verified_at
        text phone UK
        timestamptz phone_verified_at
        timestamptz created_at
        bigint generation
        boolean staff
        bytea factor
        bigint last_step
    }
    google {
        uuid account_id PK, FK
        text issuer
        text subject
    }
    session {
        uuid id PK
        uuid account_id FK
        bytea access_hash UK
        bytea refresh_hash UK
        text device
        timestamptz created_at
        timestamptz last_used
        timestamptz access_until
        timestamptz expires_at
        timestamptz fresh_until
        timestamptz revoked_at
    }
    challenge {
        uuid id PK
        uuid account_id FK
        uuid session_id FK
        bigint generation
        text target
        text purpose
        bytea digest
        integer attempts
        timestamptz created_at
        timestamptz expires_at
        timestamptz used_at
    }
    proof {
        bytea digest PK
        uuid account_id FK
        bigint generation
        uuid session_id FK
        text purpose
        bytea secret
        timestamptz expires_at
    }
    backup {
        uuid account_id PK, FK
        bytea digest PK
    }
    activity {
        bigint id PK
        uuid account_id FK
        text event
        text request_id
        timestamptz occurred_at
    }
    attempt {
        bytea bucket
        timestamptz occurred_at
    }
    activation {
        uuid account_id PK, FK
        uuid event_id UK
        text event_type
        integer version
        text source
        text request_id
        timestamptz occurred_at
    }
    delivery {
        uuid id PK
        uuid account_id FK
        uuid challenge_id FK
        text capability
        bytea payload
        integer attempts
        timestamptz available_at
        timestamptz created_at
    }
    review {
        uuid id PK
        bytea payload
        timestamptz created_at
        timestamptz resolved_at
    }
```

## Data dictionary and invariants

| Record | Ownership and constraints |
| --- | --- |
| account | Stable future profile owner. Store one lowercase verified email and at most one verified E.164 phone. The phone and verification timestamp change together. Generation invalidates pending proofs. The encrypted authenticator seed and last accepted step prevent replay. Staff is a login gate only. |
| google | Account primary key limits each owner to one link. Issuer and subject together are unique. Email matching cannot create a link. |
| session | Two unique keyed digests rotate together. Access lasts 15 minutes. Last use controls 30-day idle expiry. Absolute expiry is fixed at 90 days. Freshness is a separate five-minute session-bound permission. An index covers unrevoked sessions by owner. |
| challenge | Contact is indexed with creation time for resend limits. Account may be absent before signup. Session binds sensitive changes. Purpose, generation, expiry, use time and five attempts restrict redemption. |
| proof | Single-purpose continuation for factor, device admission or setup. Setup includes a sealed seed and session ID. Proofs expire in five minutes. |
| backup | Composite key supports atomic deletion on use. Ten digests per enrollment, no plaintext backups. |
| activity | Owner, timestamp and ID index supports history. Unattributed failed proofs can lack an owner. Request ID links audit events to sanitized HTTP logs. |
| attempt | Sliding-window samples keyed by a hashed bucket. Duplicates count independently. Each sample is transient and has no external references. |
| activation | A unique durable AccountActivated fact keyed by account. Event ID, source, version, subject account, time and request ID support future idempotent consumers. |
| delivery | A sealed code or alert. The nullable challenge link distinguishes code delivery from mandatory alerts. Availability time and challenge indexes support retries and invalidation. |
| review | Encrypted reply address for manual support. No account relationship is asserted before ownership investigation. No automatic approval. |
| deletion | M02 pending request keyed by account. The worker locks the owner before erasure. Delivery rows now carry a nullable account reference for cleanup. |

## Data lifecycle

The enabled delivery worker removes expired proofs, attempt samples older
than 15 minutes and challenges older than one hour once detached from the
queue. Successful sends delete encrypted payloads. Consumed, exhausted or
expired challenges lose pending sends on worker cleanup. A paused worker
delays cleanup, while expiry checks still run at verification.

Verified contacts and pending targets are queryable personal data. Restrict
database access and backups. Set review, audit, failed delivery and revoked
session retention before accepting real users. The 90-day activity view
limits visibility only. [Phase 5 erasure](profiles-membership.md) handles these foreign keys
and personal fields explicitly.

## Verified staging boundary

The migration service creates campuschart_accounts on the same Render cluster
as campuschart. It applies the existing ledger independently and provisions
cc_account_api and cc_account_worker. PUBLIC has no CONNECT privilege on the
new database. No rows are copied from the demo. Verified staging imports the
[Phase 20.5 directory](../testing/phase-20-5.md) and retires the SRU placeholder.
The schema diagram above remains unchanged. Both databases share compute,
storage limits and expiry. This is unsuitable for durable production accounts.
