# Phase 19.13 staff administration and audit

Continue with [session recovery and account isolation](phase-19-14.md).

Follow [local setup](phase-19-2.md). In `infrastructure/local`, run
`node stack.mjs --test --staff-only` for this scenario or `npm test` for
the complete browser suite. The database is disposable. The staging label
binds local API and worker permissions to the same isolated deployment.

The harness creates synthetic principals and recent identity proofs.
It skips the [deployment bootstrap ceremony](../modules/staff.md).
Staff login and grant changes use HTTPS with separate Chrome cookie jars.
The owner and operator dashboards, role catalogue and audit log must render
in Chrome. The API checks the following transitions.

```mermaid
sequenceDiagram
    Owner->>API: Propose a 30 minute operator grant
    API-->>Owner: Reject self-approval
    Administrator->>API: Approve invitation
    Candidate->>API: Accept and refresh identity proof
    API-->>Candidate: Reject invitation replay
    Candidate->>API: Start staff session and read worker health
    Administrator->>API: Revoke grant
    API-->>Candidate: Deny operations access
    Auditor->>API: Read staff events
```

Check that the pending count increases, the heartbeat is healthy, public
capabilities omit staff switches, and only the auditor among the tested
audit readers can retrieve the case reference. The candidate email must
stay out of audit results. Staff logout must block the owner dashboard.

The API needs insert privileges for alert and moderation queue triggers
during provisioning. The worker reads the deployment and writes heartbeat
status. Reserved exports and announcements remain disabled.
