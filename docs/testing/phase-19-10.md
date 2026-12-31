# Phase 19.10 notifications

Continue with [analytics and reporting](phase-19-11.md).

After [local setup](phase-19-2.md), run `npm test` in `infrastructure/local`.
Use `node stack.mjs --test --notifications-only` for an isolated run without
the earlier workflows. Each run creates a new PostgreSQL cluster and a
loopback HTTPS endpoint. No external email service is involved.

The API exposes inbox and preference capabilities. The worker enables
delivery, charts, awards, releases, collaborations, integrations, reminders,
grouping, digests, email and cleanup. See the [module guide](../modules/notifications.md)
for policy, timing and channel limitations.

## What to verify

- The full run checks that the onboarded artist receives notices about
  submissions, chart placements, awards and corrections.
- The isolated scenario uses two sessions for a verified listener. Follow
  an artist through the API and publish a fixture release in the disposable
  database. The worker creates a release alert and an achievement alert.
  Replaying the worker leaves a single release notice. A new-device event
  supplies a separate account alert.
- Use the browser to toggle read and unread. Compare the displayed count
  with the second session and its stored read timestamps. Open the song,
  mark the fan inbox as read and check that the account alert remains
  unread. Clear the account count separately. Archive through the API and
  verify the archived list.
- Verify that a stale preference version returns HTTP 409. Toggle New music
  in the browser, reload after each change and publish a release each time.
  Re-enabling alerts applies to future releases only.

## Local delivery

```mermaid
sequenceDiagram
    participant DB as PostgreSQL
    participant W as Worker
    participant S as Local HTTPS sink
    participant B as Browser
    DB->>W: Committed source events and preferences
    W->>DB: Store notice and optional grouped mail job
    W->>S: Send fixed template with delivery key
    S-->>W: Temporary failure
    W->>DB: Schedule retry
    W->>S: Retry with same key
    S-->>W: Accepted with message ID
    W->>DB: Store delivery result
    B->>DB: Read and update inbox through the API
```

Optional notifications use a dedicated token and path separate from sign-in
codes. The sink checks the template, relative path and delivery key. For the
test listener only, it returns HTTP 503 once. The test disables quiet hours
for this account and advances only its queued release job past the grouping
and retry delays. It verifies the stored provider reference against the
sink receipt. Real provider acceptance, mailbox delivery and push are
outside this local check.
