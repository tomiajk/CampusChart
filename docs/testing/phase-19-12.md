# Phase 19.12 moderation and appeals

Continue with [staff administration and audit](phase-19-13.md).

Follow [local setup](phase-19-2.md), then run `npm test` in
`infrastructure/local`. For a focused check run
`node stack.mjs --test --moderation-only`. Both use Chrome, HTTPS, the API,
the worker and disposable PostgreSQL. The focused run seeds the same
published Signal Lantern song used by the analytics scenario.

The API advertises reports, appeals, evidence and rights. Review, integrity
and escalation stay internal. The worker also has cleanup enabled.
See the [moderation module](../modules/moderation.md) for policy details.

## Expected sequence

```mermaid
sequenceDiagram
    Fan->>API: Report incorrect attribution
    Fan->>API: Submit a second report
    API-->>Reviewer: One case with two reports
    Worker->>PostgreSQL: Process overdue case
    Reviewer->>API: Propose a 24-hour hold
    Approver->>API: Approve hold
    Artist->>API: Appeal while song is hidden
    Appeals reviewer->>Artist: Request more information
    Artist->>API: Reply privately
    Appeals reviewer->>API: Overturn hold
    API-->>Fan: Song visible in catalogue and search
```

The harness seeds separate authenticated accounts. Staff role grants
provision queue access through the database trigger. Only the fixture
case deadline is moved into the past. Two worker passes must produce one
escalation for that version.

- In Chrome, the fan reports the song and opens the receipt. The artist
  cannot read that receipt. Staff can inspect evidence in the case detail.
- The reviewer proposes a hold and a second staff member approves it
  through the staff UI. API checks reject stale updates and self-approval.
  Verify public visibility before approval and removal after approval.
- The artist appeals through the account UI. A duplicate appeal fails.
  Neither original decision maker can take the appeal. The song remains
  hidden until the independent reviewer overturns the hold.
- The artist replies in Chrome and sees the outcome. The fan receipt
  excludes the private reply. Check the account notification, public song
  endpoint and search results after reinstatement.

For additional coverage of rights, guest safety reports and sanctions,
run `go test -count=1 ./internal/moderation ./tests/integration` from
`apps/api` with the integration database configured.
