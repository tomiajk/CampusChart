# Phase 19.14 session recovery and account isolation

Continue with [offline chart isolation](phase-19-15.md).

Run `npm test` in `infrastructure/local` after [local setup](phase-19-2.md).
Use the full suite because the test reuses the artist and fan created by
onboarding and the follow saved during engagement. Focused module runs
skip this journey.

The [readiness review](phase-19-1.md) identified session expiry and
concurrent refresh as open checks. This scenario exercises the existing
account loader in Chrome over HTTPS. The test changes timestamps on one
live fixture session at a time in disposable PostgreSQL. The browser keeps
the original cookies until the server rotates or clears them.

```mermaid
sequenceDiagram
    participant Fan as Fan browser
    participant API
    participant Artist as Artist in same browser
    Fan->>API: Load account after access expiry without Web Locks
    API-->>Fan: 401 and client redirects to sign-in
    Fan->>API: Open account in two tabs with Web Locks
    Fan->>API: Send one refresh request
    API-->>Fan: Rotate cookies and restore profile in both tabs
    Fan->>API: Read saved follow and sign out
    Artist->>API: Verify email code and load artist profile
    API-->>Artist: Empty artist follow list
    Artist->>API: Attempt refresh after session revocation
    API-->>Artist: 401 on refresh and private reads
```

Without Web Locks the test requires zero refresh responses and an unchanged
refresh cookie. With locks it requires one successful refresh, a different
refresh cookie and both fan headings. The second login uses a code from
the local mail sink. After revocation the account page must redirect to
sign-in and the library and artist profile must reject access.

This covers online account loading. Offline cache isolation, staff factor
enrollment and recovery during an in-flight write remain separate checks.
