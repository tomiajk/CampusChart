# M15 · Staff administration and audit

19 December 2026 · [Policy](../analytics-moderation-admin-review.md) ·
[OpenAPI](../../contracts/openapi.yaml) · [ERD](../database/staff.md) ·
[Architecture](../architecture/staff.md) · [Decision](../decisions/016-staff.md)

## Provision a disposable staging environment

1. Follow [backend setup](../backend.md) through migration 032. Use synthetic
   accounts, independent identity keys, a test mail sink and a dedicated database.
   Set `CC_STAFF_ENVIRONMENT=staging`. Enable M01 email, sessions and the needed
   staff capabilities on the API. Keep the deployment allowlist authoritative.
2. Create two different named M01 accounts with verified email and confirmed
   authenticator factors. Both complete the M01 reauth challenge with email
   code and authenticator within five minutes of the ceremony.
3. On the deployment host set `CC_OWNER_ACCOUNT` and `CC_ADMIN_ACCOUNT` to
   those account UUIDs and `CC_BOOTSTRAP_CONFIRM` to the exact environment.
   Run `go run ./cmd/staff-bootstrap` from `apps/api`. One transaction installs
   the owner and access administrator. A repeat fails. Remove bootstrap-only
   settings from the process environment. The command never creates logins.
4. Both people **reauthenticate again** because granting staff status clears
   prior proofs. POST /v1/staff/session with the M01 cookie and X-CC-Request
   set to 1. The Secure, HttpOnly, SameSite Strict staff cookie requires HTTPS.
   Preserve the parent M01 session and rotate it through ordinary M01 refresh.
   A new staff login replaces the prior cookie. DELETE the staff session to
   sign out of the workspace.
5. Run a worker with `staff.operations` and the matching environment for
   heartbeat reporting. Restarting the API records changed capability names
   after bootstrap. No environment secrets appear in the operational view.

## Capability switches

| Switch | Implemented behavior |
| --- | --- |
| staff.access | Required for all staff and legacy admin authority. Anonymous and ordinary account activity remains independent. |
| staff.roles | Role catalogue, grants, revocation and invitation acceptance |
| staff.approvals | Grant approvals and protected actions. Enable with roles for provisioning. |
| staff.audit.read | Read redacted history with an auditor grant. Required audit writes have no switch. |
| staff.operations | Operator diagnostics, alert review, incidents and optional worker heartbeat |
| staff.dashboards | Current counts of accounts, eligible artists, public songs, non-retired institutions, open and overdue cases and outstanding approval requests |
| staff.exports, staff.announcements | Reserved with no active routes |

## Access and approval workflow

Use both cookies and send X-CC-Request 1 for writes. Include an opaque
X-CC-Reason reference such as `CASE-123` on business mutations and support
lookups. Never enter a person’s name, email, OTP or evidence. Login and
logout do not require the reason. Privileged writes other than logout
require a live authenticator step within five minutes. Existing domain
freshness checks remain active. Staff sessions expire after 15 idle minutes
or eight hours total. Inactivity for 30 days blocks access. An approved
reactivation replaces dormant grants. Review grants every three months.

GET /v1/staff/roles lists the fixed catalogue. Owner and access_admin can
propose privileges for another account. POST /v1/staff/grants with account_id,
role, scope, version and optional minutes. Version zero selects a first invite.
Use the principal version from GET /v1/staff/grants for an existing principal.
Scope is `*` or one exact UUID on supported resource routes. A scoped grant
does not authorize unrestricted queue reads. Temporary grants last 1–60
minutes. Owner grants require global scope and no expiry.

A different administrator reviews GET /v1/staff/approvals and posts to
/v1/staff/approvals/{id}. Communicate the approved ID privately. The target
alone uses POST /v1/staff/invitations/{id}/accept with M01 step-up, even
before their first staff session. Invitations expire 24 hours after proposal.
Grant changes invalidate the recipient's staff session. DELETE
/v1/staff/grants/{id} revokes immediately. The final owner is protected.

| Role | Reach |
| --- | --- |
| owner, access_admin | Governance. Owner also has the aggregate dashboard |
| institutions, music, integrations | Directory, submission and recording link workflows respectively |
| moderator, rights, appeals, integrity | General and safety cases, rights queue, independent appeals and integrity queue respectively. Integrity also covers ranking simulations and decisions. M14 checks conflicts. |
| publisher, awards, editor | Chart publication, award review and editorial picks respectively |
| support | Masked lookup GET /v1/staff/support/{id} with case reference |
| analyst, operator, auditor | Aggregate dashboard, operations and read-only audit respectively |
| communications | Reserved until the approved communications workflow exists |

For direct artist suspension or award revocation, a 202 response returns
approval_id. A different qualified reviewer sends X-CC-Approval with that ID
and repeats the same command and reason reference within 24 hours. A 202 has
no sanction effect. M14 decisions continue through their case workflow.
The moderator image preview is GET /v1/admin/media/{id}. Personal media reads
use the owner path. Audit, approvals, grants, alerts and incidents return up to
50 entries. Pass the final ID as before for the next page. Incident states
advance from open through contained and restored to closed, with the current
version and a new tracking reference for each update.

GET /v1/staff/operations includes up to 50 expired M12 leases without
recipients or message bodies. POST /v1/staff/operations/mail/{id}/retry with
the displayed attempt number. One operation run records the recovery. The
worker must still be enabled and checks eligibility and consent again.
Active leases, exhausted jobs and repeated requests return a conflict.

## Checks and limits

Run `go test -count=1 -run TestStaff ./internal/identity ./internal/staff ./tests/integration`
against a migrated disposable database. Tests cover bootstrap replay, backup-code
separation, environment mismatch, cookie replacement, idle expiry, stale
approval, cross-role denial, revocation, independent suspension approval,
final-owner protection, rollback on audit failure and append-only history.

Production readiness still requires the separate Next.js staff workspace,
hardware-backed emergency access, supervised recovery, external alerts and
tamper-evident audit storage, retention review, backup and restore drills,
additional service-specific retries and richer operational metrics. M04, bulk exports,
announcements, custom roles and runtime switch editing remain unavailable.
Central staff audit covers authenticated requests reaching the guard. Record
malformed and unauthenticated attempts at the gateway without request bodies.
No production bootstrap, provisioning or deployment is performed by this phase.

For verified staging use the [Render provisioning procedure](../guides/staff-render.md).
