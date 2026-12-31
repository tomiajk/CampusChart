# Phase 19.17 staff bootstrap, recovery and security history

Continue with [account and artist lifecycle](phase-19-18.md).

Follow [local setup](phase-19-2.md). From `infrastructure/local` run
`node stack.mjs --test --bootstrap-only` separately from the ordinary suite.
Allow a full email cooldown plus the next authenticator interval. The
command creates a disposable database and skips the usual deployment
and reviewer inserts. Worker heartbeat reporting requires the deployment
row, so this run leaves it disabled. Run `npm test` separately to cover
the seeded staff workflows and heartbeat.

## Bootstrap

The harness builds [staff-bootstrap](../../apps/api/cmd/staff-bootstrap/main.go)
and supplies the disposable database URL and staging confirmation to
that process. Only use the [staff deployment guide](../modules/staff.md)
for a real deployment. The local harness seeds synthetic accounts and
ordinary fresh sessions, clears authenticator proofs, and enrolls factors
using the API. Verification codes come from the local worker sink and an
in-memory authenticator.

```mermaid
sequenceDiagram
    Owner->>API: Verify email and authenticator
    Command->>PostgreSQL: Attempt bootstrap with only one proof
    PostgreSQL-->>Command: Roll back
    Administrator->>API: Verify email and authenticator
    Command->>PostgreSQL: Install two distinct principals
    PostgreSQL-->>Command: Commit grants and two audit events
    Command->>PostgreSQL: Repeat bootstrap
    PostgreSQL-->>Command: Reject repeat
    Administrator->>API: Reauthenticate and open staff session
    Administrator->>API: Attempt final owner revocation
    API-->>Administrator: Reject with 409
```

Missing proofs, duplicate identities and mismatched confirmation must fail.
The expected failure cases print bootstrap rejection messages. A successful
run exits zero. Both principals must lose their pre-bootstrap proofs.

## Recovery

- A manual support request returns a reference without granting access.
- A fan who has lost the authenticator can use **Recover account** in
  Chrome with a verified email and unused backup code. The previous
  browser must lose access to security history.
- The recovered account must see factor enrollment, backup use and recovery
  events. A fresh challenge rejects the consumed backup code.
- A staff account cannot use automated email recovery even with a valid
  backup code. The requesting browser must remain signed out.

This rehearsal does not approve manual support requests, replace a lost
staff authenticator or exercise external mail or SMS providers.
