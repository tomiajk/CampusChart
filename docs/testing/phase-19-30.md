# Phase 19 acceptance and sign-off

30 December 2026 · CampusCharts · Windows · application revision `3b0cbcf`

**Decision: accept the local integration milestone.** The next environment
still needs its own release review. This decision covers the Next.js
production build against a local Go API and worker on disposable PostgreSQL
17 through migration 032. It grants no deployment approval.

## Evidence

| Gate | Result |
| --- | --- |
| Production web build and web unit tests | Passed, 57 tests with no skips |
| Web CI browser fixtures | All 21 suites passed, including four corrected suites on rerun |
| Main integrated browser regression | Passed, including disabled capabilities, session recovery, private data isolation and offline charts |
| Isolated account lifecycle and staff bootstrap | Passed with separate temporary databases and the local delivery sink |
| Go build, vet and database-backed package tests | Passed, including replay of the migration command |
| OpenAPI parser and route audit | Passed for 48 pages, 188 operations, 160 paths, 116 switches and 71 public capabilities |
| Standalone HTML prototype | All 12 scripts passed using local HTML |

The sign-off changes only documentation and browser tests. Four suites
initially failed. The chart check now waits for an image with a nonzero
natural width before decoding it. Connected recovery supplies a synthetic
session cookie, current preferences and capability responses. Onboarding
checks that an artist must submit a photo for review and select the approved
image. Platform and song-link fixtures advertise the channel features they
exercise. The preview navigation crawl reached 47 of 48 route patterns.
The connected campus journey separately verified the edition route.

## Repeat the checks

1. Follow [local prerequisites](phase-19-2.md) and install the locked
   dependencies in `contracts/checks`. Run `node contracts/checks/check.cjs`.
2. Follow the [regression commands](phase-19-29.md#reproduce-on-a-disposable-local-stack).
   Run each scenario separately and require all exit codes to be zero.
   Compare both status reports to the committed baseline before accepting
   changes. The summary alone does not detect missing successful workflows.
3. From `apps/api`, use [an isolated migrated database](../backend.md).
   Repeat the migration command against the same cluster, then run
   `go build ./...`, `go vet ./...` and `go test -count=1 -p 1 ./...` with
   `TEST_DATABASE_URL` set for the tests. Shut down the disposable cluster.
4. On the same web build run every browser script in the
   [web workflow](../../.github/workflows/web.yml). Follow the
   [prototype instructions](phase-18-completion.md) for the root scripts.

The [main](phase-19-29-coverage.md) and [extended](phase-19-29-extended.md)
status reports reproduced the previous results. Their union contains 157
operations with a 2xx or 3xx response and one expected 403-only operation
(staff authenticator removal). Thirty operations were unobserved. No
registered operation returned a 5xx. The [coverage audit](phase-19-29.md)
lists separate Go evidence and the nine operations without dedicated web
calls. Direct API setup and server rendering also contribute to these counts.

## Original acceptance risks

| Priority | Decision and evidence |
| --- | --- |
| P0 connectivity | Accept local [HTTPS routing](phase-19-2.md), secure cookies, fresh sign-in and [profile onboarding](phase-19-3.md). The worker delivers to a local inbox. |
| P0 capability discovery | Accept [empty, partial, failed and restored responses](../../infrastructure/local/discovery.mjs). Public switches determine available controls. The API still enforces authorization. |
| P0 identity and staff | Accept [refresh and account isolation](phase-19-14.md), [factor enrollment](phase-19-16.md), [bootstrap and recovery](phase-19-17.md), independent approvals and denied role actions. |
| P0 first-party activity | Accept [fan actions and daily deduplication](phase-19-6.md), [ranking eligibility and publication](phase-19-7.md) and [analytics](phase-19-11.md). Ranking uses separate seeded competitive fixtures. Provider metrics remain outside scoring. |
| P1 governance and trust | Include [moderation and appeals](phase-19-12.md), [staff audit](phase-19-13.md), [institutions](phase-19-19.md), [media review](phase-19-20.md) and [artist administration](phase-19-21.md). |
| P1 account controls | Include [deactivation, erasure and restoration](phase-19-18.md), membership, transfer and upload cancellation. Leave dedicated Google unlink, factor removal and security history UI open. |
| P1 artists and providers | Include [release management](phase-19-4.md), [claims](phase-19-5.md), [collaboration](phase-19-22.md) and [provider consent and statistics](phase-19-23.md) with the synthetic adapter. |
| P1 public discovery | Include [awards](phase-19-8.md), [combined search](phase-19-9.md), [offline isolation](phase-19-15.md), [public handles and sharing](phase-19-24.md). Separate song search and genre pages remain outside this gate. |
| P1 private discovery and inbox | Include [delivery and retries](phase-19-10.md), [history and library controls](phase-19-25.md) and [followed releases and inbox recovery](phase-19-26-27.md). Counts refresh on a 15-second cycle. |
| P1 API consistency | Include [write markers and request correlation](phase-19-28.md). The browser matches the server reference on rejected guest reports. Do not archive raw request logs. |

## Boundaries for the next review

- Keep the [remaining API scenarios](phase-19-29.md#separate-server-evidence)
  visible. In particular, exercise authorized factor removal, primary
  channel selection, support lookup, alert review and the appeal alias
  before claiming full HTTP coverage. M04 stays deferred.
- Qualify live OAuth callbacks, phone and email delivery, provider revocation,
  object storage, trusted HTTPS routing, worker restarts and deployment
  recovery separately. Local simulations establish no external service SLA.
- Run the [Linux race and container checks](../../.github/workflows/backend.yml)
  in CI. This Windows run had no GCC or running Docker engine. Complete
  [manual device and assistive technology checks](phase-18-accessibility.md)
  on target hardware.
