# 003 · Shared HTTP boundary

Accepted 18 December 2026 for Phase 3.

The HTTP layer owns transport behaviour. The application connects feature
handlers to Chi, preventing a cycle between the HTTP and badge packages.
Public discovery exposes an explicit allowlist. The awards worker, secrets
and future staff flags must stay out of the response. A disabled route is
absent so a caller cannot distinguish it from a missing resource.

## Correlation and error handling

Generate a random 128-bit ID at entry. Ignore caller-supplied IDs. Attach it
to the request context, X-Request-ID header, error body and structured logs.
Log only a matched route template, method, status and elapsed milliseconds
alongside the ID. Omit raw URLs, request data and panic values. A panic before
headers produces a safe 500. After a partial write, abort the connection
to avoid appending a second JSON document.

Marshal bounded responses before sending headers. This trades a small buffer
for a reliable error status on encoding failure. ReadJSON is ready for future
JSON commands. Callers pass a byte limit and a typed request struct. Reject
unsupported media types (415), oversized bodies (413), malformed or multiple
values, null and unknown fields (400). Domain validation (422), authentication
(401), authorization (403) and conflicts (409) belong to future handlers.
There are no public write or session endpoints in this phase.

## Timeouts, overload and browser access

Give requests an eight-second cooperative context deadline, below the
ten-second server write timeout. Handlers must propagate cancellation.
If a handler returns without writing after the deadline, send 504. The badge
query has its own three-second budget and returns 503 on query failure.

Limit concurrent catalogue requests per process to the configured pool maximum.
Each request uses one connection. A full gate returns 429 with a one-second
retry hint. This protects the local queue. Per-account login throttling needs
identity and remains part of M01. Liveness and capabilities stay independent.

Default to no-store and same-origin browser access. Public caching needs an
invalidation policy. Decide trusted cross-origin deployments, credentialed
CORS and CSRF handling with session design before enabling browser writes.

## Verification

Run go test ./internal/httpapi ./internal/app from apps/api. Test response
headers, ID propagation, privacy, strict decoding, timeout, panic recovery,
slot release, hidden capabilities and re-enabling. Use a disposable migrated
database for the successful catalogue path as described in the
[backend guide](../backend.md). Check the [contract](../../contracts/openapi.yaml)
against enabled, disabled and unavailable catalogue responses.
