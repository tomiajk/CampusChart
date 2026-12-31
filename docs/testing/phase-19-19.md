# Phase 19.19 institution administration and membership

Follow [local setup](phase-19-2.md). From `infrastructure/local` run
`node stack.mjs --test --membership-only` for the focused browser test
or `npm test` for the complete suite. To test the production web build,
first run `npm run build` from `apps/web` and add `--production-web` to the
stack command. The fixtures use fictional institutions, synthetic sessions
and a disposable database.

## Workflow

```mermaid
sequenceDiagram
    Fan->>API: Request missing campus in Settings
    Staff->>API: Read grouped suggestions
    Staff->>API: Register recognized institution with audit reference
    API-->>Fan: Return listing in public search
    Artist->>API: Transfer with current profile version
    API->>Database: Close previous period and open next at the same instant
    API-->>Artist: Increment shared version and clear department
    Staff->>API: Retire institution with audit reference
    API-->>Artist: Exclude retired campus from new selections
```

- In **Settings → Campus membership**, submit a missing name and state.
  Repeating the request must leave one suggestion. A request confers no
  membership and supplies no proof of student status.
- Open **Staff → Institutions** with an institutions grant. Verify
  recognition separately before registering. Search by alias, check the
  faculty and department, and confirm approved domains stay private.
  A moderator, ordinary account, missing reason or expired authenticator
  proof must not authorize directory changes.
- The test creates the fan and artist profiles through the API. Check an
  invalid department and an early transfer. Move only the fixture's initial
  start time back 2,160 hours. Reject stale versions and the same campus.
  Transfer through Chrome, reload and confirm the destination. Verify
  adjacent periods, stable artist ID, cleared department, unchanged fan
  affiliation and renewed cooldown.
- Retire through Chrome. Verify search and direct lookup exclude the campus,
  transfer rejects it and both accepted and denied actions appear in audit.

The [database tests](../../apps/api/tests/integration/profiles_test.go)
also cover queue pagination, alias matching, overlapping periods, historical
lookup at the exact transfer boundary, and reactivation after a retired
campus is replaced. Run `go test -count=1 ./tests/integration` from
`apps/api` with TEST_DATABASE_URL pointing to a migrated disposable database.
See [membership policy](../modules/profiles-membership.md).

Next, see [Phase 19.20 media and storage](phase-19-20.md).
