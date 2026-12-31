# Phase 19.24 public sharing

Follow [local setup](phase-19-2.md). Run `npm run build` in `apps/web`.
From `infrastructure/local`, run
`node stack.mjs --test --production-web --sharing-only` for the
[guest scenario](../../infrastructure/local/sharing.mjs) with a seeded
release. Omit the last flag to include studio publication, signed-in
[engagement checks](../../infrastructure/local/engagement.mjs) and
the remaining browser suite.

## Link resolution

```mermaid
sequenceDiagram
    participant Guest
    participant Web as Next.js
    participant API as Go API
    Guest->>Web: Visit /@name
    Web->>API: Resolve public handle without cookies
    opt Reserved former public name
        API-->>Web: Redirect to current handle
        Web-->>Guest: Same-site handle redirect
        Guest->>Web: Visit current handle
        Web->>API: Resolve current handle
    end
    API-->>Web: Public artist ID
    Web-->>Guest: Temporary redirect to stable artist page
    Guest->>API: Request share destination or PNG
    alt Sharing allowed
        API-->>Guest: Relative path or card
    else Hidden or unavailable
        API-->>Guest: No share data
    end
```

## Acceptance checks

- Resolve mixed case, spaces and a Unicode rename. Verify that the previous
  name reaches the same artist and an unknown handle returns 404.
- Disable sharing with the old page open. Check that copy fails, card and
  target requests return 404 and a fresh page hides the controls. Re-enable
  sharing and verify the stable URL. A private follower count must be absent
  while a visible zero like count remains visible.
- Copy artist, campus and song URLs in an isolated browser context. The
  clipboard is simulated to preserve the user's clipboard. Verify the
  actual downloaded PNG signatures and dimensions for square, portrait,
  wide and story formats across both styles.
- In the full run, follow and like an artist and like a song. Check the
  displayed counts, the signed-in share events and daily deduplication.

See [engagement](../modules/engagement.md) and the
[API register](phase-19-1-api.md).

Next, see [Phase 19.25 history and library controls](phase-19-25.md).
