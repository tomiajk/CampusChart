# Phase 19.21 artist administration

Follow [local setup](phase-19-2.md). Run `npm run build` from `apps/web`.
From `infrastructure/local`, run
`node stack.mjs --test --production-web --artist-admin-only` for the
[focused scenario](../../infrastructure/local/artist-admin.mjs). Omit
`--artist-admin-only` to include onboarding and the full regression suite.

## Staff workflow

Open Artist administration at `/staff/artists` with fresh moderator access.
Load the artist UUID. The response contains only the profile version and
three decision flags. The page remains available when the public profile
is hidden. Use an opaque audit reference for every change.

```mermaid
sequenceDiagram
    participant A as First moderator
    participant API as Staff and profiles API
    participant B as Second moderator
    participant Guest as Public reader
    A->>API: Load flags and version
    A->>API: Suspend with version and reference
    API-->>A: 202 and approval ID
    Guest->>API: Read artist
    API-->>Guest: 200
    B->>API: Load flags and check version
    B->>API: Repeat with same reference and approval ID
    API-->>B: 204 and version advanced
    Guest->>API: Read artist
    API-->>Guest: 404
    B->>API: Reinstate with current version and reference
    API-->>B: 204 and version advanced
    Guest->>API: Read artist
    API-->>Guest: 200
```

## Acceptance checks

The local fixture creates a synthetic artist, two moderator sessions and a
music reviewer. It uses the real staff session endpoint and disposable
PostgreSQL. Login and factor enrollment are covered separately in
[Phase 19.17](phase-19-17.md).

- Deny the owner and music reviewer access to decision state.
- Verify and unverify an artist, grant and remove official institution
  status, and check both flags on the public API.
- Reject a stale version. Confirm the response contains no personal fields.
- Reject the proposer as approver, a changed reference and a replayed ID.
  Confirm the independent approval hides the artist and reinstatement restores it.
- Inspect the audit trail for pending, rejected and applied changes.

See [profiles and membership](../modules/profiles-membership.md).

Next, see [Phase 19.22 collaborator credits](phase-19-22.md).
