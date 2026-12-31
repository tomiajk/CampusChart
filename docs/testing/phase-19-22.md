# Phase 19.22 music collaborator invitations

Follow [local setup](phase-19-2.md). Build with `npm run build` in
`apps/web`. From `infrastructure/local`, run
`node stack.mjs --test --production-web --collaborators-only` for the
artist onboarding and release workflow. Omit the final flag for the
complete regression suite.

## Consent workflow

```mermaid
sequenceDiagram
    participant Owner as Song owner
    participant API as Studio API
    participant Guest as Invited artist
    participant Staff as Music reviewer
    Owner->>API: Save revision with registered artist ID and role
    Guest->>API: List pending credits
    Guest->>API: Decline using song ID and version
    Owner->>API: Submit with current version
    API-->>Owner: 409 until all registered credits are accepted
    Owner->>API: Save replacement credit
    Guest->>API: Accept current invitation
    Owner->>API: Save another revision
    API-->>Guest: Fresh invitation in studio
    Guest->>API: Accept current revision within 14 days
    Owner->>API: Reload and submit
    Staff->>API: Review and schedule
    API-->>Owner: Public song lists accepted credits after publication
```

## Acceptance checks

The [scenario](../../infrastructure/local/collaborators.mjs) uses separate
browser sessions and disposable PostgreSQL. The owner signs up through the
browser. The guest starts with a synthetic session and creates both profiles
through the API.

- Add a primary collaborator by artist UUID. Verify the invitation does
  not grant access to the private draft. Block pending and declined credits.
- Remove the primary credit, add a featured credit and reject the stale
  response. Accept once and reject replay.
- Save new metadata, preserving the registered credit, genre and language.
  Check that consent resets. Move the pending deadline into the past in
  the fixture, verify the inbox excludes it and reject a late answer.
- Accept the final revision, reload the owner studio and complete the
  [release workflow](phase-19-4.md). Check the credited artist and role
  through the public API and guest song page.

See [music policy](../modules/music.md).

Next, see [Phase 19.23 provider statistics](phase-19-23.md).
