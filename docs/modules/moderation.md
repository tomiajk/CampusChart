# M14 · Reporting, review and appeals

19 December 2026 · [Policy](../analytics-moderation-admin-review.md) ·
[API](../../contracts/openapi.yaml) · [Architecture](../architecture/moderation.md) ·
[ERD](../database/moderation.md) · [Decision](../decisions/015-moderation.md)

## Staging setup

Apply migrations through 027. Use the M01 session configuration and add
the relevant switches to `CC_MODULES`. Keep production switches off pending
privacy, safety, rights and staffing review.

| Switch under moderation.* | Effect |
| --- | --- |
| reports | Authenticated complaints and guest location reports |
| review | Fresh M01 staff session and explicit queue grant for staff operations |
| appeals | Independent appeal submission via /v1/appeals or /v1/me/appeals |
| evidence | Optional private reference up to 500 characters, visible only to authorized staff |
| rights | Rights intake and specialist review |
| integrity | Staff access to manipulation and external chart and award review |
| escalation | Worker flags overdue work, upcoming restriction reviews and information reminders. On the API it keeps guest safety intake available during a reports pause |
| cleanup | Worker removes expired restricted data and throttle entries |

With identity active, existing receipts, affected-party history, information
responses and appeal status remain accessible. Enable notifications.inbox
for generic account notices. Schedule both worker switches regularly.
Provision `moderation.grant_scope` explicitly for trusted test staff in
general, safety, rights, integrity or conduct queues. A staff flag alone
cannot read evidence. Separate operational staff administration belongs to M15.

## Client workflow

1. POST /v1/reports with kind, target, category and explanation. Use the artist
   ID for institution claims, song ID for artwork or credits, link claim ID for
   links and edition ID for charts. The server resolves revisions even when
   discovery is blocked. Never submit credentials or dangerous material.
2. GET the returned status_url with the reporting session. Guest submissions
   use /v1/reports/guest, kind location and a precise reference as target.
   Include `X-CC-Request: 1` even without a session. Missing markers and
   cross-site writes return 403 before intake. See [Phase 19.28](../testing/phase-19-28.md).
   Rights claims require a contact email, authority, work, basis, remedy
   and declaration. Anonymous safety receipts have no status URL.
3. Each account and each guest address digest gets ten ordinary attempts per
   rolling hour and a separate ten critical attempts. Guest throttling uses the
   direct network peer. Validate trusted proxy configuration before deployment.
4. Staff read /v1/staff/cases and the /{id} detail. Send version, action and
   private reason to /transitions or /decisions. Triage, self-assign and
   investigate before deciding. Request information for seven days, extend,
   resume investigation or recuse. Affected users read /v1/me/moderation.
   Both parties can reply once per request version at
   /v1/me/moderation/{id}/responses. They never receive one another's text.
5. Dismiss, warn, request correction or refer for specialist action.
   Holds cover songs or links. Suspension uses the existing profile suspension
   boundary and leaves sessions and appeals available. A 24-hour emergency
   hold on a critical case can be issued by a safety reviewer. Other holds,
   suspension and permanent catalogue/link removal require a different
   approver. Reject a proposal through reject_proposal. Explicit release
   clears this case's sanction. Review deadlines never decide a case.
6. Appeal once with decision_id, explanation and optional reference. The
   default source moderation uses the decision UUID and 14 days from issuance.
   Source music uses a rejected or changes-requested submission UUID. Source
   chart uses an edition UUID and source award a decimal award ID. Chart terms
   use 7/14/30 days for weekly/monthly/yearly decisions. Other decisions use
   14 days. Appeals leave restrictions active. Different eligible staff can
   uphold, amend to a nonrestrictive finding, overturn or remand.

## Acceptance and remaining work

Run `go test -count=1 -run TestModeration ./internal/moderation ./tests/integration`
with the [disposable PostgreSQL workflow](../backend.md). Tests cover duplicate
intake, identity isolation, stale approval, queue pauses, private replies,
concurrent appeal decisions, catalogue restoration, guest validation and
idempotent escalation.

Binary evidence, malware scanning, temporary file downloads, contact
verification, external on-call delivery, independent outage channels,
holiday calendars and bespoke rights procedures remain pending. The queue
and affected history currently return up to 100 rows. Escalation records
require staff monitoring. No automatic domain correction consumer, external
cache purge or retrospective award reconciliation is enabled. Use the owning
module's approval procedures. Chart appeal eligibility currently requires
a placed subject in the current revision. Displacement and exceptional late
appeals require specialist handling. Validate separation of duties, privacy
and measured response times before real-user rollout.
