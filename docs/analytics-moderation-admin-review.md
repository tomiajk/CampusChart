# M13–M15 · Analytics, moderation and administration

17 December 2026 · Provisionally adopted in [revision 31](requirements.md).
[Earlier decisions](requirements.md) remain in force. M13 uses revision 8
and the institution-only scope of revision 28. M14 preserves M09 and M10
appeal rights. M15 preserves mandatory administrator 2FA and audit controls.
Numerical limits are adjustable staging defaults. Operational targets require
validation. Legal deadlines and disclosure duties require separate review.
Review privacy, rights, safeguarding, retention and disclosure procedures before
processing real users or claims. Store UTC timestamps. Use Africa/Lagos for
calendar periods and show explicit start and end dates.

## M13 · Advanced artist analytics

See [Phase 14 implementation and outstanding targets](modules/analytics.md)
for the staging subset of this policy.

### 13.1 · Access and ownership

Private to the active artist owner. Use the authenticated account and current
credit permissions on every view, export and download. Confirmed primary artists
see the same aggregate song report, never one another’s account analytics.
Show total shared recording activity and the requesting artist’s separate
ranking allocation. Featured artists get public song details and their own
profile activity only. Labels, managers and teams have no inherited access.
A removed collaborator loses future report access immediately. Retain archived
song history privately. Preserve analytics during fan-only conversion and hide
the workspace until reactivation. Pending deletion blocks reports and exports.
No routine staff access to individual artist reports.

### 13.2 · Reports

- Overview — end-of-window followers, follows, unfollows, net change, unique
  signed-in supporters, profile views, likes, saves, destination opens,
  top songs and institutions, official chart placements and award history.
- Song — one canonical song across all versions. Show views, unique viewers,
  likes, saves, changes, clicks by provider, referrals and trend. Preserve
  dates when switching songs. No follower counts attributed to individual songs.
- Audience — distribution of current followers at period end, engagement by
  institution at event time, returning supporters, distinct institutions and
  concentration. No fan identities, exact locations, individual histories,
  demographic inference or lists of who liked, saved or opened content.
- Discovery — impressions, clicks and source groups for search, Explore, artist
  profile, official charts, institution, Following, editorial and direct/unknown.
  Attribute the immediate CampusCharts entry surface once per view. Strip raw
  referrers, query strings and personal identifiers. No claims of causation.
- Competitive — show official rank, previous position, peak, appearances,
  medals and M08 contribution breakdown. Label provisional owner-only feedback.
  Corrected revisions supersede earlier displays. Analytics never writes scores.
- Releases — compare the first 7 or 28 complete post-publication days across
  up to five songs. Do not compare partial windows as if complete. Count a
  shared song once per report, never add artist reports into platform totals.

### 13.3 · Measurement dictionary

| Measurement | Definition |
|---|---|
| Active followers | Active relationships at window end, including prior followers |
| Net growth | Ending minus opening followers. Show adjustments for removals, reinstatement or invalidated accounts separately |
| Unique supporters | Distinct eligible signed-in accounts taking a positive follow, artist/song like or song save action within scope and period |
| Views | One qualified detail visit per signed-in viewer, target and Lagos day. Exclude refreshes, bots and self views. Keep guests separate as aggregate traffic |
| Unique viewers | Distinct signed-in viewers across the entire window. Never sum daily unique counts |
| Likes and saves | Show active totals separately from distinct new actor-item actions during window and reversals. Toggle spam cannot inflate counts |
| Destination opens | One account/song/provider/day for provider breakdown. Separately report distinct openers deduplicated across providers. Neither measures streams |
| Share intent | A share control activation, never confirmed external delivery |
| Exposure | First visible card per account/item/surface/day with at least half visible for one second, contingent on approved collection |
| Discovery click rate | Unique clicked exposures divided by qualifying exposures from the same surface and window |
| Viewer engagement rate | Distinct signed-in viewers who also liked or saved that song in the window divided by distinct signed-in song viewers |
| Returning supporter | A supporter in both the selected and immediately preceding equal-length windows |

Exclude confirmed abuse and own-work interactions by credited contributors.
Report guest traffic separately and never derive cross-device guest identities.
No chart points from views, shares or destination opens. A denominator of zero
or incomplete tracking gives unavailable, with a reason.

### 13.4 · Periods, comparisons and reliability

Default 28 complete days. Offer 7 and 28 daily buckets and 12 completed Monday–
Sunday weeks, each against the preceding equal interval. Current partial day
is separate and labelled. Use a graph and an accessible exact-values table
with the same filters. Offer previous period, absolute change and percent change
where the baseline is positive. Use percentage points for changes in rates.
A measured zero is valid. Pre-release, disabled, missing, restricted and stale
periods have separate states. Never interpolate gaps or infer zero from missing
records. Suppress misleading comparisons and explain partial coverage.

Example: 400 opening followers + 65 new − 15 unfollows = 450 closing, net +50,
growth 12.5% with no adjustments. 120 engaged of 600 unique viewers = 20%.
A previous 15% rate makes the increase 5 percentage points. 80 people opening
two different providers produce 160 provider-specific opens and 80 openers.

Target 15-minute preliminary first-party updates, daily reconciliation by 06:00,
and visible last successful refresh and coverage. A late event recomputes the
affected aggregate. Do not mutate published charts. Material changes invalidate
report caches. Provider reporting follows M06 independently. Show authorized
observations only in separate provider panels with source, status and timestamp.
No combined totals, score impact, first-party CSV inclusion or invented counts.

### 13.5 · Privacy, retention and exports

Suppress institution and referral breakdowns with fewer than 10 distinct people
per displayed cell. Group small cells into Other only when the combined group is
safe. Suppress complementary cells or the whole breakdown where subtraction
could expose a small group. Apply the same checks across dates, filters, tables,
cards and exports. Keep Unknown separate from an identified institution when safe.
Assign one institution per supporter at period end for audience totals. Label
non-additive unique breakdowns and reconcile additive ones internally.

CSV uses the same permissions, dates, scope, suppressed values, coverage,
comparisons and daily/weekly series as the UI. Include metric definitions and
generation time. Exclude fan IDs, contact data, raw events and provider metrics.
Escape spreadsheet formulas. Disable export for wholly unavailable data. Limit
to 10 jobs per account per hour. Reauthorize download and expire private files
after 24 hours. Cancel on access loss. Log scope and outcome, never CSV contents.

Apply a 90-day maximum for detailed analytics events and 24 months for
protected aggregates, reducing identifiers earlier where possible. Use separate
purpose-limited, minimum necessary distinct-account rollups for the 168-day
comparison of two 12-week windows. Never extend personal browsing history for
analytics. Honor privacy controls and deletion, recompute affected projections
and preserve anonymized official history. No external analytics trackers by default.

### 13.6 · Data, switches and tests

PostgreSQL reporting projections for time buckets, audience snapshots, source
and destination counts, coverage, deduplication, reconciliation and export jobs.
Go workers consume idempotent first-party events. M06 owns provider observations.
GET /v1/me/analytics and /v1/me/songs/{id}/analytics, POST /v1/me/analytics/exports
and authenticated job status/download. Keep private responses out of shared caches.

Independently gate analytics.collect, reports, songs, audience, referrals, releases,
export, providers and summaries. First-party reports and CSV on, providers
conditional, summaries opt-in. Defer forecasting, benchmarks, team access,
custom ranges, PDF and real-time feeds. Turning off collection creates coverage
gaps. Ranking and publication remain operational.
Test cross-account denial, revoked collaborator, 9/10 threshold, zero baseline,
mixed missing periods, yearly boundary, repeated taps, export parity, late replay
and provider outage.

## M14 · Reporting, moderation and appeals

See [Phase 15 staging coverage](modules/moderation.md) for implemented controls and outstanding operational work.

### 14.1 · Intake and scope

Signed-in fans and artists can report profiles, releases, artwork, credits,
recording links, public institution claims, chart manipulation, awards and
account abuse, including blocked targets. Provide a separate guest route for
rights holders and safety reports, with a reachable contact for follow-up.
Permit anonymous safety tips with limited tracking and no entitlement to private
case details. Separate confidential reporting from anonymity. Do not disclose
reporter identity in routine public or subject-facing responses.
No student status or institutional documents required. Use the existing support
route for missing institutions, ordinary bugs and access recovery.

Reason codes include impersonation, misleading affiliation, wrong credits or
links, duplicate songs, rights claims, explicit labelling, offensive artwork,
harassment, threats, hate, privacy exposure, scams, spam, manipulation, account
compromise, staff misconduct and other with explanation. Store target ID and
revision, category, concise explanation up to 2,000 characters, optional evidence,
time and contact preference. Give a case reference and safe status link.

Keep the M07 limit of 10 ordinary reports per account per hour. Merge duplicate
reports as evidence on one case while protecting each reporter. Apply guest
abuse controls and preserve an urgent safety escalation route. Deliberately
abusive reporting warrants investigation. An unsubstantiated report is not
proof of misconduct. Report count alone never changes a score or removes content.

### 14.2 · Evidence and case handling

Up to five optional JPEG, PNG or PDF files of 10 MB each. Quarantine files,
validate bytes and sizes, scan and strip metadata from reviewer previews.
Use separate private storage, temporary authorized downloads and audited access.
Never request passwords or OTPs. Avoid unnecessary IDs. For dangerous or illegal
material accept a location/reference and escalate to trained staff rather than
requesting reuploads. Keep original evidence restricted with integrity hashes.

Received → triaged → assigned → investigating → awaiting information if needed
→ decision → resolved or dismissed → appealed → closed. Record all transitions,
actor, evidence references, time, reason, deadline and notification state.
Reopen only for a valid appeal, substantial new evidence or authorized correction.
Reject duplicate decisions on a stale case version. Staff must recuse for
self-interest, affiliated artists, their own actions and prior appeal decisions.

| Priority | Examples | Triage target | Initial action target |
|---|---|---|---|
| Critical | Immediate safety risk, active takeover, exposed private information | 15 minutes | 1 hour |
| High | Active fraud before publication, impersonation, serious rights dispute | 4 hours | 24 hours |
| Standard | Wrong attribution, links, duplicate releases, content complaints | 1 working day | 3 working days |
| Low | Minor metadata or non-urgent policy issues | 2 working days | 5 working days |

These are internal targets for staffed queues. Critical targets require on-call
coverage before launch. Escalate overdue cases. Never approve, penalize or
dismiss automatically due to elapsed time. Give seven days for ordinary evidence
requests with reminders and extensions where warranted. Escalate rights and
safety cases under separately reviewed procedures.

### 14.3 · Actions and proportionality

Prefer the narrowest effective remedy. No finding → dismiss. Correctable metadata
→ request changes. Wrong attribution → M05 review. Bad link → hide that link
through M06. Confirmed invalid engagement → M08 exclusion, then M09/M10 review
where history is affected. Do not assume the artist arranged an attack.
Shared networks or similar behaviour alone are insufficient evidence.
Conflicting institution claims go to affiliation review without silently enabling
M04. Use authorized M03 changes prospectively. No administrative point editing.

Possible actions include guidance, warning, correction request, removal from
discovery, link restriction, temporary content hold, release restriction,
competitive suspension, account suspension, permanent removal or reinstatement.
Standard temporary terms are 24 hours, 7 days or 30 days. Review severity,
intent, evidence and valid prior findings over 180 days. No automatic strike
ladder. Require independent approval for permanent penalties, ownership
transfers, historical corrections and extended restrictions. A trained responder
may impose a narrow emergency hold for up to 24 hours pending review. Escalate
before expiry. Require a new documented decision for any extension. Do not
automatically restore unsafe material solely because review is delayed.

Enforcement persists when intake or staff tools are disabled. Apply restrictions
to API responses, search, sharing, cached content, jobs and notifications.
Keep appeal and recovery routes accessible. Preserve unaffected fan capabilities
where possible. Restore valid access and correct derived records when overturned.
A report does not disclose private fan activity or erase chart history.

### 14.4 · Rights and outcomes

Collect claimant contact, authority, original work, exact disputed item, basis,
requested remedy, evidence and declaration. Route to a rights specialist.
Preserve the disputed revision, record responses, give affected parties an
appropriate opportunity to respond and escalate unresolved conflicts. Do not
automatically transfer ownership, disclose claimant details or decide legal
title from platform metadata. Confirm applicable deadlines and disclosure
obligations with qualified counsel before launch.

Reporter sees receipt, progress and a limited outcome. Affected party receives
the applicable rule, action, scope, duration, safe reason and appeal deadline.
Withhold sensitive evidence, staff notes and fraud detection methods. Use
M12 for notices, with authenticated case pages authoritative.

### 14.5 · Appeals and retention

Keep weekly/monthly/yearly chart windows at 7/14/30 days from publication
or material revision for the affected decision. Non-chart awards and ordinary
moderation, music and attribution decisions get 14 days from notice. Allow
one initial appeal per decision, new evidence and a different reviewer.
Target resolution in 3–7 working days. Allow exceptional escalation for
material new evidence, safety or rights obligations. Appeal alone does not
suspend a valid sanction. Record upheld, amended, overturned or remanded.
Restore original award identity where applicable and reconcile downstream effects.
Corrected official editions follow M09 approval and notice procedures.

Retain ordinary evidence for 90 days after final closure and 24 months for
minimal case decisions and appeal metadata. Restrict, justify and periodically
review holds. Do not destroy evidence during active disputes. Minimize reporter
data after closure. Do not reuse files for unrelated analytics.

### 14.6 · Contracts, switches and tests

Store cases, linked reports, assignments, evidence, decision versions, sanctions,
appeals, deadlines and audit references. Domain owners execute authorized changes
via idempotent commands. POST /v1/reports, GET /v1/me/reports/{id}, POST
/v1/appeals, GET /v1/me/appeals/{id} and scoped staff case queues/decisions.
Use moderation.reports, review, appeals, evidence, rights, integrity and escalation
switches. No automated final sanctions. Maintain alternative intake for urgent
issues and time-limited appeals during outages. Test mass reporting, malicious
files, identity redaction, conflicting reviewers, simultaneous decisions,
expiry, paused queues, appeals and downstream restoration.

## M15 · Staff administration and audit

See [Phase 16 staging controls and pending operational procedures](modules/staff.md).

### 15.1 · Access model

Separate staff workspace and staff sessions from public profiles. No public
staff registration, shared admin passwords or implicit permissions from artist
status. Deny by default. Check account status, role, resource scope, operation,
conflicts and recent authentication on every request. Restrict by environment,
queue, institution or case where applicable. Log access to sensitive data.
A dashboard hiding a button is not an authorization boundary.

| Role | Scope | Exclusions |
|---|---|---|
| Platform owner | Bootstrap, staffing and governance | No unilateral audit edits or score overrides |
| Access administrator | Invite, revoke, grant scoped roles | No self-grants or unilateral elevation |
| Support | Masked account lookup and support cases | No raw secrets, evidence or direct login as user |
| Institution manager | Directory, aliases, missing institutions and transfers | No publication or scores |
| Music reviewer | Release review and credits | No self-review or unilateral ownership transfer |
| Integration reviewer | Link claims, imports and connection health | No credential access |
| Moderator | Reports and ordinary temporary remedies | No final decision on own appeal |
| Rights specialist | Restricted ownership and rights evidence | No unrelated account access |
| Appeals reviewer | Independent appeal outcomes | No original decision on same case |
| Integrity analyst | Investigate exclusions and simulate recalculation | No direct score editing or publishing |
| Chart publisher | Validate, approve and schedule official editions | Cannot approve own run or correction |
| Awards manager | Rule proposals, simulations and reconciliation | No arbitrary competitive grants |
| Editor | Discovery collections, genres and placements | No organic ranking edits |
| Communications manager | Templates, notices and digests | No unilateral bulk sends |
| Analyst | Aggregated platform reporting | No identifiable fan exports |
| Operator | Health, jobs, safe retries and incident response | No unrestricted user or business data |
| Auditor | Read-only scoped histories | No business mutations |
| Verification reviewer | Deferred with M04 | No MVP evidence access |

Roles are permission bundles. A small team can combine compatible roles, but
the same person cannot satisfy both sides of an approval by changing roles.
If only one authorized person exists, hold protected actions and use a second
test identity for staging simulations only.

### 15.2 · Provisioning and sessions

Bootstrap the first named owner with a one-time, environment-bound deployment
command, verified address and mandatory 2FA. Disable bootstrap after success.
Invite a second named administrator through a documented bootstrap ceremony
before enabling high-impact operations. Subsequent invitations are single-use,
expire in 24 hours and require approved scopes. Prefer passkeys where supported,
with managed authenticator fallback. Require stronger step-up for sensitive
actions. No SMS-only administrator access. Protect staff recovery with two
independent authorized reviewers and out-of-band identity checks.

Set staff idle expiry of 15 minutes, absolute life of 8 hours, one concurrent
staff session, reauthentication within 5 minutes for critical actions. Revoke
on offboarding, compromise, role removal or recovery. Review grants quarterly,
suspend inactive staff access after 30 days and require explicit reactivation.
Temporary elevation expires within 60 minutes. Protect the final active owner
from accidental removal. Alert security on privilege changes.

### 15.3 · Administration capabilities

- Overview shows active accounts, artists, public releases, institution coverage,
  eligible entries, queue age, review targets, pending approvals, failed jobs,
  delivery health and incidents. Provide dates, filters, definitions and freshness.
- Support accounts, access recovery, institutions, music, credits, rights,
  integrations, appeals, rankings, schedules, archives, award corrections,
  editorial placements, genre catalogues, announcements and report exports.
  Use owner-module commands. No generic database editor or user impersonation.
- Display masked contact data by default. Require a recorded case, scoped
  authorization and logged reveal for necessary fields. Never display secrets,
  raw credentials, OTPs, backup codes or private messages as routine support.
- Keep production and staging identity, data, keys, storage, queues and outbound
  destinations independent. Use synthetic staging accounts and a mail sink.

### 15.4 · Approval matrix

| Action | Required control |
|---|---|
| Read ordinary dashboards | Scoped authorization |
| Low-risk metadata edits, issue warning, reject invalid link, approved safe retry | One authorized person, reason and audit |
| Urgent containment or staff access revocation | One authorized responder, alert and independent review |
| Chart publication, rule activation, backfill, edition correction or competitive medal revocation | Independent proposer and approver, preview and impact diff |
| Ownership transfer, catalogue merge, extended or permanent sanction, staff recovery or privilege elevation | Two distinct people, evidence and step-up |
| Editorial promotion, broad announcement, sensitive bulk export, permanent purge override | Preview, scoped second approval, expiry and audit |
| Direct ranking edits, manual win creation, self-approval, arbitrary SQL, audit erasure | Prohibited |

Bind approval to exact payload, environment, version and target. Any edit
invalidates approval. Expire unused approvals after 24 hours unless an approved
schedule explicitly sets execution time. Recheck permissions, dependencies,
versions and idempotency at execution. Block bulk actions without dry-run
counts and sample impact. Never silently exceed an approved audience.

### 15.5 · Feature controls and operations

Keep the deployment allowlist authoritative. The first staff UI displays
effective configuration, dependency health and change history. Operators
submit reviewed configuration changes via deployment. No public write endpoint
or unrestricted live flag editor. Future runtime switches require scoped access,
expiry, owner, rollback and audit. Separate operational disablement from rule
changes, which apply to future periods after simulation and approval.
Never bypass authentication, privacy, existing sanctions, audit, duplicate
prevention or ranking integrity through a switch.

Provide queue depth, oldest job, failures, retry counts, reconciliation,
worker heartbeat, provider status and publication readiness. Limit retries
to idempotent tasks with scope and reason. Gate mass replays. Support a
maintenance banner and read-only operation while preserving sign-out, safety
intake and prior published charts where possible. Record incident owner,
severity, timeline, containment, restoration and follow-up. Test restore and
rollback before live data. Provisional recovery targets are 15 minutes maximum
data loss and four hours to restore, subject to load and recovery testing.

### 15.6 · Audit and emergency access

Write append-only audit evidence with the privileged mutation. Include actor,
role, authorization context, action, reason, redacted change summary, target,
timestamp, request ID, outcome, environment, approval and case references.
Block mutation when required audit persistence fails. Record denied attempts
and sensitive reads. Keep tamper-evident copies outside application write
permissions. Do not log secrets, documents, unredacted contacts or sensitive
payloads. Restrict audit searches and exports and log those accesses too.
Use 24 months for ordinary staff audit events and 36 months for high-impact
access and moderation decisions. Preserve official edition and award histories
under their own retention. Review deletion, holds and necessity before launch.

Emergency access is separate, named, hardware-protected and time-bound to
30 minutes. Require a reason, alert a second operator immediately and review
within 24 hours. Limit to containment and restoration. No self-grants, score
overrides, evidence destruction or bypass of required approvals. Rehearse
quarterly and rotate emergency credentials after use.

### 15.7 · Contracts, switches and tests

PostgreSQL records staff principals, invites, grants, approval requests, scope,
sessions, audits, emergency events and operation runs. Keep business records in
their owning modules. Suggested /v1/staff routes for roles, grants, approvals,
audit, queues, incidents and module-specific actions. Use cursor pagination,
request IDs, version checks and bounded exports. Staff access, role management,
audit reads, operations, dashboards, approvals, exports and announcements are
separate staff.* capabilities. Audit writes remain mandatory. Defer unrestricted
custom roles, runtime configuration and sensitive exports until controls pass.
Test cross-role denial, revoked sessions, two identities for one actor, stale
approvals, audit outage, staging isolation, failed retry, last-owner protection,
emergency expiry and access to public charts when staff tools are disabled.

## Additional operating policies adopted with revision 31

### M13 · Analytics details

Artist reporting is free. Use the same selected window across Overview, Audience,
Music, Engagement, Discovery, Destinations, Charts, Awards, Comparisons and
Reports. Add a separate partial Today view. Target near-real-time follower
totals where available and daily audience snapshots. For profile conversion,
divide eligible visitors who subsequently follow by unique visitors who could
follow. For save and destination conversion, divide viewers taking that action
by unique viewers of the song in the same window. Match populations and
suppress unsafe groups. Include comparison, destination, institution and chart
history CSVs. Defer emailed schedules, Excel, PDF and public report links.
Gate institution reports, destinations, comparisons and chart reporting
independently. Keep real-time feeds and benchmarking off initially.

### M14 · Intake and safeguards

Support institution representatives, authorized agents and internal reports.
Provide free intake with a declaration where applicable. Route staff misconduct
to independent senior review. Keep impersonation, institutional reporting and
notifications independently configurable. AI review, community review and
automated sanctions are off. Remove temporary uploads after processing.
Restrict video evidence to a future reviewed workflow. Keep high-impact
administrative decisions for 36 months under M15. Retain anonymized official
chart corrections under M09.

### M15 · Workspace and recovery

Use separate admin applications and staff sessions per environment. Proposed
hosts are admin.campuscharts.com and admin.staging.campuscharts.com, subject to
provisioning. Support mobile layouts. Scope operational dashboards by role.
Include registration, activation, retention, DAU, WAU, MAU, institution adoption,
engagement, content reviews, service health and infrastructure costs where
available. Show denominators and periods. Staff cannot read private activity
by default. Keep each admin domain independently switchable.

Expose disabled, enabled, read-only, maintenance, internal testing, limited
rollout and deprecated states as supported. Track owner, dependencies, version,
environment, actor, reason, effective dates and rollback instructions. Phase one
uses deployment control. Defer live dashboard changes, scheduled and percentage
rollouts to a later approved phase. Keep user impersonation off.

Use automated encrypted backups, separate storage, point-in-time recovery,
quarterly recovery exercises, restoration testing before major releases and
a migration rollback plan. Retain temporary approvals with the corresponding
audit records, diagnostics for 30–90 days and failed job details for 90 days.
Validate the 15-minute data loss and four-hour recovery targets in drills.
