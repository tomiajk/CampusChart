# M02 and M03 · Database design

18 December 2026 · [Migration 003](../../apps/api/migrations/003_profiles_membership.sql)
and [migration 004](../../apps/api/migrations/004_public_history.sql).
The latter keeps private name history out of redirects and separates stored
derivatives from interrupted uploads.

## Profiles and deletion

```mermaid
erDiagram
    IDENTITY_ACCOUNT ||--o| OWNER : configures
    IDENTITY_ACCOUNT ||--o| DELETION : schedules
    OWNER ||--o| ARTIST : adds
    OWNER ||--o{ PREVIOUS_NAME : reserves
    ARTIST ||--|| PRIVACY : controls
    ARTIST |o--o{ REPORT : concerns
    IDENTITY_ACCOUNT ||--o{ REPORT : files
    OWNER {
        uuid account_id PK,FK
        text username
        text name_key UK
        timestamptz renamed_at
        bigint version
        jsonb fan
        uuid affiliation FK
        boolean suspended
    }
    ARTIST {
        uuid id PK
        uuid account_id FK,UK
        jsonb details
        uuid department_id FK
        timestamptz inactive_since
        boolean verified
        boolean official
    }
    PRIVACY {
        uuid artist_id PK,FK
        jsonb settings
    }
    PREVIOUS_NAME {
        bigint id PK
        uuid account_id FK
        text username
        text name_key
        timestamptz changed_at
        timestamptz release_at
        boolean was_public
    }
    RESERVED {
        text name_key PK
    }
    MEDIA {
        uuid id PK
        uuid account_id
        text kind
        text state
        timestamptz created_at
        timestamptz uploaded_at
    }
    EVENT {
        bigint id PK
        uuid event_id UK
        integer version
        text source
        uuid subject
        uuid actor
        text event
        text request_id
        timestamptz occurred_at
    }
    REPORT {
        uuid id PK
        uuid artist_id FK
        uuid reporter FK
        text category
        timestamptz created_at
    }
    DELETION {
        uuid account_id PK,FK
        timestamptz requested_at
        timestamptz due_at
    }
    CLEANUP {
        uuid account_id PK
        uuid artist_id
        timestamptz completed_at
        timestamptz media_completed_at
    }
```

| Table | Invariant and use |
| --- | --- |
| profiles.owner | One shared name and edit version per configured account. An unconfigured account reads as a private fan at version zero. Fan JSON contains private fields and preferences. The optional affiliation never supplies artist eligibility. |
| profiles.artist | Stable UUID and unique owner. Artist JSON holds independent full name, gender, biography, genres and profile links. Inactivity hides publication without destroying identity. |
| profiles.privacy | One settings object per artist, inserted in the same transaction. Only the 13 [defined controls](../modules.md) are accepted. |
| profiles.previous_name | Retains entered spelling, normalized key and release time. Key and deadline index expedites conflict checks. Only formerly public names redirect. |
| profiles.reserved | Protected folded names. The deployment seeds platform and administrative terms. |
| profiles.media | Generated object ID, owner, role and lifecycle state. A partial unique index permits one active image per owner and kind. Uploaded time is required before attachment. The existing approved value means ready for attachment after storage succeeds. Completed legacy pending drafts also qualify. Owner ID deliberately outlives the account for object cleanup. |
| profiles.event | Durable change history for future consumers. Subject and actor are stable UUIDs without display names. The version is the event schema version. Actor and time index supports the edit limit. |
| profiles.report | One report per artist, reporter and category. Reports alone never change publication. |
| identity.deletion | One request per owner, indexed by due time. Restoration removes the row. Identity delivery now has an optional owner foreign key for cleanup. |
| profiles.cleanup | Survives account removal. Records database completion and independent object completion. Historical consumers can resolve the former artist ID to an anonymous attribution. |

## Institutions

```mermaid
erDiagram
    INSTITUTION ||--o{ DEPARTMENT : groups
    INSTITUTION |o--o{ OWNER : fan_affiliation
    DEPARTMENT |o--o{ ARTIST : optional
    ARTIST ||--o{ PERIOD : declares
    INSTITUTION ||--o{ PERIOD : hosts
    IDENTITY_ACCOUNT ||--o{ REQUEST : submits
    INSTITUTION {
        uuid id PK
        text country
        text state
        text kind
        text name
        text initials
        text_array aliases
        text_array domains
        timestamptz retired_at
        uuid registered_by
        timestamptz created_at
    }
    DEPARTMENT {
        uuid id PK
        uuid institution_id FK
        text faculty
        text name
    }
    PERIOD {
        uuid artist_id PK,FK
        uuid institution_id FK
        timestamptz starts_at PK
        timestamptz ends_at
        boolean alumni
    }
    REQUEST {
        uuid id PK
        uuid account_id FK
        text name
        text state
        timestamptz requested_at
    }
```

| Table | Invariant and use |
| --- | --- |
| membership.institution | Recognized NG institution registered by staff. One ID spans locations. Name is unique ignoring case. Initials and names use PostgreSQL full-text search with partial name and alias matches. Aliases and approved domains are PostgreSQL text arrays. |
| membership.department | Faculty and department name are unique together within the institution. A transfer clears the former department. |
| membership.period | Primary key pairs artist with start time. A GiST exclusion constraint prevents overlap for the same artist. The end is exclusive and a null end means open. Alumni status is stored but never inferred. |
| membership.request | A missing-institution request is unique by owner, name and state. It never creates a selectable institution directly. |

All instants use timestamptz. The ranking consumer should call membership.At
with the start of its own competitive period. A retirement removes new
selection and discovery only. Privacy controls do not rewrite membership.
Account erasure removes personal membership rows. Future published editions
must keep their own immutable institution, rank and score snapshots.

## 034 • Artist application status

```mermaid
erDiagram
  PROFILES_OWNER ||--o| PROFILES_ARTIST : owns
  PROFILES_ARTIST {
    uuid id PK
    uuid account_id FK
    boolean verified
    timestamptz verification_requested_at
    timestamptz verification_declined_at
  }
``

Nullable timestamps mark the current pending request or decline. At most one
can be set. Verified artists have neither. Both null on an unverified profile
means available. The partial index orders pending applications by timestamp
and artist ID. Existing profile events and staff audit retain decision history.
The application fields follow the artist row through account deletion.

### Role selection

identity.account.staff selects the administrative account experience. Staff
conversion marks an active profiles.artist row inactive. The existing
profiles.owner row retains private fan data. A non-staff account with an
active artist row uses only its artist profile. No new role table is needed.
