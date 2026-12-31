# Phase 19.29 — Full regression and API coverage

The main, account lifecycle and staff bootstrap runs passed on 30 December
2026. Together they reached 158 of 188 registered operations (84.0%).
157 returned a 2xx or 3xx response. Only disableFactor returned an error
without a success, the expected [staff protection denial](../../infrastructure/local/authenticator.mjs).
30 were unobserved. No registered operation returned a 5xx in the final runs.
Run the summary below to list the outstanding IDs.

## Reproduce on a disposable local stack

Follow [Windows prerequisites](phase-19-2.md). Stop any interactive local
stack first. Run these commands in order from the repository root and stop
on any failure. The three scenarios use separate temporary clusters on the
same port. No staging credentials or live providers are required.

```powershell
pwsh -File docs/testing/phase-19-1-check.ps1
npm test --prefix apps/web
npm run build --prefix apps/web
node infrastructure/local/coverage.mjs
node infrastructure/local/coverage.mjs --extended
node infrastructure/local/coverage.mjs --summary
```

Also run Go vet, unit tests and the [disposable database suite](../backend.md)
separately. Go test traffic is excluded from the local HTTP counts.

```mermaid
flowchart TD
  Contract[OpenAPI] --> Walk[Compare Chi routes and capability switches]
  Register[API register] --> Walk
  Register --> Match[Match method and registered route template]
  Main[Production web regression] --> Match
  Extra[Staff bootstrap and account lifecycle] --> Match
  Match --> A[Main status sets]
  Match --> B[Extended status sets]
  A --> Union[Union by operation ID]
  B --> Union
  Union --> Review[Review errors and missing workflows]
```

## Interpreting the evidence

- The [register](phase-19-1-api.md) names source consumers. The Go audit
  verifies route registration, operation IDs, authentication schemes and
  switch combinations. Registration alone says nothing about a runtime call.
- [Main](phase-19-29-coverage.md) and [extended](phase-19-29-extended.md)
  observations include browser traffic, server rendering and direct fixture
  API calls. Only registered method and path pairs count. The report keeps
  operation IDs and sets of status codes. It excludes raw paths, request IDs,
  payloads, credentials, unmatched requests and intercepted browser responses.
- Each run requires its completion marker, successful exit and HTTP evidence
  before writing a report. A failed run leaves previous reports in place.
  Regenerate both files from the same checkout before interpreting the union.
  The summary rejects missing or stale IDs and flags observed server errors.
- A 2xx or 3xx response is evidence of reachability. Individual workflow
  assertions cover user-visible behavior. An unobserved operation may have
  Go coverage, a disabled dependency or a different web entry point.

## Findings on 30 December 2026

The static check covered 48 pages, 188 operations, 160 paths and 116
switches, including 71 public switches. It now compares each operation ID
to the register. The appeal alias POST /v1/me/appeals was incorrectly named
listAppeals. Its corrected ID is submitMyAppeal. Regenerate any client that
used the former name. The HTTP behavior is unchanged.

The initial regression returned 503 for public songs with no artwork.
Filtering out null artwork references before scanning a Go string lets
the existing missing-row branch return 404. A failed read of a referenced
object still returns 503. [Discovery](../../apps/api/tests/integration/discovery_test.go)
checks the song remains available. [Music](../../apps/api/tests/integration/music_test.go)
checks actual JPEG delivery.

The isolated lifecycle test inserted random bytes as a provider credential.
The worker could not revoke it. The [updated scenario](../../infrastructure/local/lifecycle.mjs)
uses the local OAuth callback for each owner in turn, checks the queued
revocation immediately after disconnect and checks the worker clears it.
No live provider credential or external storage is used.

### Web register review

Six previously flagged operations have consumers. Capabilities are read by
[Explore](../../apps/web/src/app/explore/page.tsx), activity by the
[detail tracker](../../apps/web/src/features/details/activity.tsx), enrollment
and confirmation by the [authenticator](../../apps/web/src/features/account/authenticator.tsx),
and artist deactivation and reactivation by [account settings](../../apps/web/src/features/account/lifecycle.tsx).

Nine operations still lack a dedicated web call. These fall into three groups.

| Register IDs | Current workflow | Remaining decision |
| --- | --- | --- |
| 13, 34, 30, 138 | Common reporting, Explore search and genre filters | Decide whether specialized profile reports, link reports, genre pages or song search need separate entry points. |
| 39, 99 | Immediate export download and public rankings | Add status polling if exports become asynchronous. Decide whether to surface the private ranking breakdown. |
| 56, 60, 110 | Authenticator setup, sign-in and recovery | Factor removal, Google unlink and security history need explicit account controls before claiming browser coverage. |

### Separate server evidence

The database-backed Go run includes additional operations absent from the
main HTTP trace. These tests exercise handlers with fixtures. Their results
do not increase the observed local stack totals.

| Area | Examples verified by Go tests |
| --- | --- |
| Identity | [Account and device tests](../../apps/api/internal/identity/identity_test.go) cover continuation, session revocation, simulated Google binding and unlink. |
| Discovery and music | [Genre reads](../../apps/api/tests/integration/discovery_test.go), [song search and review queue](../../apps/api/tests/integration/music_test.go), [recap and card](../../apps/api/tests/integration/engagement_test.go). |
| Reports and imports | [Profile reports](../../apps/api/tests/integration/profiles_test.go), [broken links and provider preview](../../apps/api/tests/integration/integrations_test.go). |
| Charts and awards | [Rule activation](../../apps/api/tests/integration/charts_test.go), [ranking decisions and owner breakdown](../../apps/api/tests/integration/ranking_test.go), [revocation and reconsideration](../../apps/api/tests/integration/awards_test.go). |
| Staff | [Governance](../../apps/api/tests/integration/staff_test.go) covers grants, approvals, incident creation, updates, listing and mail retries. |

Prioritize successful factor removal for an eligible non-staff owner, switching
the primary channel with multiple connections, alert review, masked support
lookup and the alternate appeal submission in future local scenarios. Never
infer successful access from a 403 or count a mock as a live provider check.
