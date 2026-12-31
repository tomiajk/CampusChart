# Phase 19.7 charts and ranking

Continue with [badges, medals and achievements](phase-19-8.md).

After [local setup](phase-19-2.md), run `npm test` from `infrastructure/local`.
For a fresh cluster with the chart and award replay scenarios, run
`node stack.mjs --test --charts-only`. Both runs use HTTPS and Chrome.

The local API enables `ranking.preview`, `ranking.compute`, `charts.publish`,
`staff.approvals`, `charts.current` and `charts.history` alongside staff access.
The worker runs `ranking.compute` and `ranking.cleanup`. Current charts and
history appear in public capabilities. Staff prepare and review through
authenticated HTTP requests. A separate guest browser reads the public result.

## Closed weekly period

The test inserts fictional accounts, memberships, reviewed releases and likes
for the week beginning 5 January 2026 in Lagos. It supplies historical coverage
and a prior rule activation so the test can run immediately. Only fixture
subjects receive historical status dates. Interactive `npm start` leaves
activation and review to staff. Follow the [publication guide](../modules/charts.md)
for prospective activation. The Go integration tests exercise activation itself.

```mermaid
sequenceDiagram
    participant A as Preparer
    participant API as Go API
    participant W as Ranking worker
    participant R as Independent publisher
    participant B as Guest browser
    A->>API: Request weekly simulation
    W->>W: Compute queued snapshot
    A->>API: Compare ranked and excluded entries
    A->>API: Prepare nationwide song and campus artist editions
    R->>API: Inspect proposals and publish with checksums
    B->>API: Browse current charts, placements and archive via Next.js
```

## Acceptance checks

- Compare 8, 7 and 6 distinct song supporters with 24, 21 and 18 points
  and positions 1 through 3. Four supporters produce an insufficient support
  exclusion under [the ranking model](../modules/ranking.md).
- Confirm unpublished proposals stay private, self-approval fails, stale
  checksums fail and a publication retry returns HTTP 200 after the initial
  HTTP 201. Compare public positions and subject IDs
  with fixture order for both series.
- Filter Latest charts by Songs and Artists. Open each edition, check the
  ordered names, inspect Chart history and return to Latest charts.

The API role needs a shared lock on ranking decisions for the final evidence
check. Its local table update grant permits that lock. The database trigger
still rejects edits to recorded decisions. Worker updates are restricted to
run state, result, checksum and completion time.
