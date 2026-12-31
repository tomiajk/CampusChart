# 016 · Live staff permissions and transactional audit

19 December 2026 · Staging decision

M01 already authenticates accounts, locks each identity and checks browser
mutations. M15 wraps that guard at the composition boundary. A second opaque
cookie binds a single staff session to one active M01 device. Storing only
its digest limits disclosure from database reads. Live grant lookup adds
database work but eliminates a token lifetime of stale permissions. The
ordinary M01 backup-code path cannot supply the stronger step-up.

A pgx nested transaction maps to a PostgreSQL savepoint. Rejected commands
roll back before a redacted denial is written. Accepted commands and audit
evidence commit together. The response callback runs after commit. A separate
logging goroutine could lose the audit record after a successful mutation.
Requests blocked before M01 authentication or JSON decoding never enter
this transaction and require infrastructure monitoring.

Bootstrap enrolls two named accounts atomically to avoid operating with only
one approver. Later invitations use existing M01 accounts with recipient
authentication and a one-time proposal ID. Deliver references via a trusted
channel. The identifier alone confers no access. Explicit wildcard grants
allow full role scope. Resource grants match exact route IDs and exclude
collection queries that could leak other resources.

Business approvals remain in their owning modules. For direct profile
suspension and award revocation, the first reviewer records a fingerprint
under the target lock. The second submits the identical command and reference.
A changed row, expired proposal or lost proposer authority prevents execution.
The dedicated M14 suspension path retains its own decision and remedy model.

The emergency and staff recovery paths require hardware identity verification
and independently staffed procedures. They remain unavailable in this build.
No password-only override, impersonation or configuration write route exists.
