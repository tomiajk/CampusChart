# Phase 19.28 — API contract and error handling

The [contract](../../contracts/openapi.yaml) assigns an operation ID to
each method and path. Existing IDs are preserved. All writes declare the
Mutation parameter. Guest safety and rights reports remain anonymous.
The shared request check runs before decoding, throttling and database work.
The marker is a browser request check and grants no account permissions.

```mermaid
sequenceDiagram
    participant Guest as Guest report dialog
    participant API as Go API
    participant DB as PostgreSQL
    Guest->>API: POST /v1/reports/guest
    API->>API: Generate request ID and check write headers
    alt Missing or invalid marker, or cross-site
        API-->>Guest: 403 with matching header and JSON request ID
        Guest->>Guest: Show local error and validated support reference
    else Marked same-origin retry
        API->>DB: Validate and record eligible tip within rate limit
        DB-->>API: Commit
        API-->>Guest: 201 with receipt and new request ID
    end
```

## Reproduction

1. From the root run `pwsh -File docs/testing/phase-19-1-check.ps1`.
   The Chi route walk checks documented operations, unique IDs and mutation
   parameters. In `apps/api` run `go test ./internal/app -run TestGuestReportWriteGuard`
   for disabled routes, missing or invalid markers, cross-site denial and
   malformed JSON after a valid marker.
2. Run `npm test` and `npm run build` in `apps/web`. The client keeps only
   a 32-character lowercase hexadecimal request ID from the response header.
   An absent or invalid header supplies no support reference.
3. Use [local setup](phase-19-2.md). In `infrastructure/local` run
   `node stack.mjs --test --production-web --moderation-only`. The browser
   removes the marker on the first submission and checks the denial ID in
   the header, body and dialog. Retry with the original form and verify a
   guest receipt without a private status link. Continue through signed-in
   reporting, enforcement, appeal and reinstatement.
4. Omit `--moderation-only` for full regression. Use a disposable database
   for [Go integration tests](../backend.md), including guest rights evidence.

No schema changes. The request ID identifies one HTTP attempt. It cannot
be used to read a case or replace a receipt.
