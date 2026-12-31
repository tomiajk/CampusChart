# Phase 19.16 authenticator enrollment and privileged access

Continue with [staff bootstrap and recovery](phase-19-17.md).

Follow [local setup](phase-19-2.md). In `infrastructure/local` run
`node stack.mjs --test --staff-only` or `npm test` for the full suite.
Allow at least two minutes for email cooldowns. The local mail sink and
authenticator simulator are for disposable accounts only.

## Enroll from a live account

Open **Settings → Sign-in & recovery → Set up authenticator**. Complete
email verification if requested. Add a time-based entry in your
authenticator app using the private setup key. Confirm the six-digit code.
Confirmation signs out other devices. Store the ten single-use backup
codes privately before dismissing them. Never include keys or codes in
support requests, screenshots or test logs.

## Expected checks

```mermaid
sequenceDiagram
    Candidate->>API: Start setup without fresh proof
    API-->>Candidate: Require verification
    Candidate->>API: Verify email and request setup
    Candidate->>API: Confirm time-based code
    API-->>Candidate: Return backup codes once
    Owner->>API: Propose temporary operator grant
    Administrator->>API: Approve invitation
    Candidate->>API: Verify email and factor and accept
    API-->>Candidate: Require new proof for staff login
    Candidate->>API: Verify again and open staff session
    API-->>Candidate: Allow operations and deny factor removal
    Administrator->>API: Revoke grant
    API-->>Candidate: Deny operations
```

The test seeds the candidate's ordinary session and clears both freshness
timestamps. Chrome uses the settings, invitations and operations pages.
The test reads the manual setup key in memory, generates successive
authenticator codes and takes email codes from the worker sink. It checks
denied operations before and after elevation, invitation replay, audit
access and immediate revocation.

The owner, access administrator and auditor remain synthetic fixtures.
This test does not perform the [initial owner bootstrap](../modules/staff.md)
or exercise an external mail service.
