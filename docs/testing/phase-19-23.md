# Phase 19.23 provider statistics and refresh

Follow [local setup](phase-19-2.md). Run `npm run build` in `apps/web`.
From `infrastructure/local`, run
`node stack.mjs --test --production-web --providers-only` for the artist
workflow. Omit the last flag for the full browser suite.

## Separate permissions

```mermaid
sequenceDiagram
    participant Artist
    participant API
    participant DB as PostgreSQL
    participant Provider as Local YouTube fixture
    participant Worker
    Artist->>API: Verify account and start channel connection
    API-->>Artist: Authorization URL and single-use state
    Artist->>API: Return synthetic code and state
    API->>Provider: Exchange code and list owned channels
    API-->>Artist: Connected channel
    Artist->>API: Authorize one confirmed public video
    API-->>Artist: Pending observation
    Worker->>Provider: Check channel, public status and counts
    Worker->>DB: Persist observation
    Artist->>API: Read video and song reports
    Artist->>API: Queue refresh
    Artist->>API: Withdraw consent
    API-->>Artist: Observation removed, link retained
    Artist->>API: Disconnect channel
    Worker->>Provider: Revoke credential
```

## Verification

- Discover capabilities and simulate a temporary connection pause. The
  fixture waits through the normal email resend cooldown before requesting
  another code. Verify the account in the browser with the local inbox.
- Start OAuth from the platforms page. The test uses the returned state
  with a synthetic code on the local HTTPS callback. Reject callback replay.
  Only the local integration build supplies simulated token, channel,
  video and revocation responses. Google sign-in, external consent screens,
  real quotas and production credentials are outside this test. Interactive
  preview leaves channel authorization disabled.
- Publish and confirm a YouTube destination. Require per-video consent.
  Verify pending state, worker collection, 4321 views, hidden likes and
  zero comments. Compare the separate provider report.
- Queue an immediate refresh, reject another within the hour and check
  that the successful observation timestamp advances after worker execution.
- Remove consent, check the missing observation and empty report, then
  disconnect the channel. Check that the worker drains revocation and clears
  the connection and observation. Verify the public recording remains linked until
  the owner explicitly unlinks it.

See the [browser scenario](../../infrastructure/local/providers.mjs),
[provider workflow tests](../../apps/api/tests/integration/integrations_test.go)
and [module guide](../modules/integrations.md).

Next, see [Phase 19.24 public sharing](phase-19-24.md).
