# M15 staff database and ERD

19 December 2026 · PostgreSQL 17 · migrations 028–032

```mermaid
erDiagram
    DEPLOYMENT ||--o{ PRINCIPAL : isolates
    DEPLOYMENT ||--o{ PROPOSAL : constrains
    DEPLOYMENT ||--o{ ACTION : binds
    DEPLOYMENT ||--o| HEARTBEAT : measures
    DEPLOYMENT ||--o{ CONFIGURATION : observes
    ACCOUNT o|..o| PRINCIPAL : identifies
    ACCOUNT ||--o{ PROPOSAL : receives
    ACCOUNT ||--o{ IDENTITY_SESSION : authenticates
    IDENTITY_SESSION ||--o| STAFF_SESSION : anchors
    PRINCIPAL ||--o| STAFF_SESSION : opens
    PRINCIPAL ||--o{ ENTITLEMENT : holds
    ROLE ||--o{ ENTITLEMENT : bundles
    ROLE ||--o{ PROPOSAL : specifies
    ROLE ||--o{ ACTION : requires
    PRINCIPAL ||--o{ PROPOSAL : proposes
    PRINCIPAL o|--o{ PROPOSAL : approves
    PRINCIPAL ||--o{ ACTION : requests
    PRINCIPAL o|--o{ ACTION : confirms
    PRINCIPAL ||--o{ OPERATION_RUN : requests
    PRINCIPAL ||--o{ INCIDENT : owns
    INCIDENT ||--|{ TIMELINE : progresses
    PRINCIPAL o|..o{ AUDIT : identifies
    PRINCIPAL o|..o{ ALERT : concerns
    STAFF_SESSION {
        uuid account PK,FK
        uuid parent FK
        bytea digest UK
        bigint version
        timestamptz started
        timestamptz touched
    }
    ENTITLEMENT {
        uuid id PK
        uuid account FK
        text role FK
        text scope
        timestamptz granted_at
        timestamptz expires_at
        timestamptz revoked_at
    }
    PROPOSAL {
        uuid id PK
        uuid target FK
        uuid proposer FK
        uuid approver FK
        bigint generation
        bigint version
        timestamptz approved_at
        timestamptz accepted_at
    }
```

The diagram uses STAFF_SESSION for `staff.session`. Dotted associations are
historical UUID references. The live view joins M01 and excludes suspended,
deleting, inactive or unqualified accounts. Erasing a former account does
not erase the audit history. The one-time bootstrap flag is the singleton
row in `staff.deployment`. Never copy a bootstrapped database between environments.

| Record | Keys, constraints and meaning |
| --- | --- |
| identity.session | Nullable authenticator_until proves a recent authenticator step. Ordinary fresh_until alone is insufficient. |
| deployment | One staging or production environment and creation time. |
| principal | Stable account UUID, environment, active status, monotonic grant version, creation and last activity. Access lapses after 30 days of inactivity. |
| role | Fixed name primary key. No runtime creation endpoint. |
| entitlement | UUID, role, account, scope wildcard or resource UUID. Optional term limited to 60 minutes. Owners must have a continuing global grant. Changes invalidate staff sessions and create alerts. |
| session | Account primary key enforces one session. Unique token digest, live M01 session FK with cascade, version, start and idle times. |
| proposal | Grant request doubles as an account-bound invitation. Locks environment, actor versions, recipient version and identity generation, role, scope, duration and reason reference. Distinct proposer, approver and target. Valid for 24 hours from creation. |
| action | Independent sign-off for a locked award or artist. Fingerprint binds the revision, reference and payload. Operation, target, environment, proposer version and role are checked separately. |
| audit | Increasing ID, environment, actor, role, route, target, reason reference, request ID, outcome, summary, approval, impact and time. Statement trigger rejects update, delete and truncate. Indexed by environment and ID. |
| alert | Privilege change with affected account, kind, creation and optional independent reviewer. |
| incident, timeline | UUID, owner, severity 1–4, state and version. Each accepted step appends an actor, reference and timestamp keyed by incident/version. |
| operation_run | UUID, requesting principal, notice ID and attempt. Unique per notice and attempt. The historical ID outlives optional delivery records. |
| heartbeat | Latest worker observation and success per deployment. An outage can leave an old observation. |
| configuration | Ordered API startup observations of changed enabled module names. Contains no secret settings. |

M14 retains its queue grants and conflict rules. The composed API checks live
M15 roles for the relevant queue. M11 picks gain proposed_at for approval
expiry. Bootstrap, grants, actions and audit are described in the
[staff guide](../modules/staff.md). Ordinary and high-impact audit retention
targets are 24 and 36 months. No automatic audit purge or external archive
is installed. Provision an independently protected copy before live use.

## Migration 033 • Staging founder

```mermaid
erDiagram
    STAFF_PRINCIPAL ||--o| STAGING_FOUNDER : designates
    STAGING_FOUNDER {
        boolean singleton PK
        uuid account FK
        timestamptz created_at
    }
``

The true-only primary key allows one designation. Account is unique and
references the principal. created_at records the grant time. Only the
migration owner manages this row. staff.live exposes founder_direct for
the designated staging principal without a configured factor. The usual
active, inactivity, suspension, deletion, expiry and revocation filters
apply. No designation is seeded by the schema migration.
