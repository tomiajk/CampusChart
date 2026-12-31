# CampusCharts backend module requirements

17 December 2026 · Revision 31 · Staging and production

[Product decisions](requirements.md) govern product behaviour. [Backend guide](backend.md)
describes the existing staging increment. This document proposes boundaries, interfaces
and tests for the remaining work. Implemented capabilities include the [M01 identity switches](modules/identity.md)
and [M02/M03 switches](modules/profiles-membership.md), plus `badges.catalogue` and `badges.awards`. Unimplemented switch names, paths,
event names and schema details remain subject to review. Product policies for
M01–M03 and M05–M15 are provisionally adopted. M04 remains deferred. Only the current [OpenAPI file](../contracts/openapi.yaml)
describes implemented HTTP endpoints. No approval is inferred from the prototype.

## How to review a module

Start with M01. Resolve its decision questions, record the answer, rationale, date
and affected tests in the product decision log, then review the data lifecycle and
API contract before writing handlers. A later module can stay undecided unless it
changes a required contract. Each numbered section is independently reviewable.
For every module, require automated tests for the examples below plus permission,
dependency failure, duplicate delivery, disabled mode and re-enabling.

## Shared engineering requirements

- **Switches.** Use the same versioned allowlist in API and worker deployments.
  Start with restart-based configuration. Empty disables optional features.
  Reject unknown switches. Each capability can be disabled separately. A disabled
  route returns 404 and its jobs and external calls stop. Expose only public UI
  capabilities through GET /v1/capabilities. Never expose secrets or staff flags.
  Stop scheduling before draining work. Preserve checkpoints and reconcile missed
  events on restart. Do not replay stale user messages without a delivery policy.
- **Dependencies.** Distinguish an unavailable read model from an unavailable
  authorization check. Omit optional sections with an availability indicator.
  Reject writes requiring unavailable proof with 503. Never grant access by
  default. Sign-out, account protection, provider revocation, audit and erasure
  remain available through a protected control path while collection is paused.
  Disabling new verification must never mark an applicant verified.
- **Ownership.** Go packages own their writes and migrations. Use explicit
  interfaces for required synchronous checks. Use transactionally recorded events
  for asynchronous work. Include event ID, schema version, source, subject ID,
  occurrence time and correlation ID. Consumers deduplicate by event ID and domain
  key, bound retries and isolate failed deliveries. Keep contact data out of events.
- **Storage.** PostgreSQL is authoritative. Use UUID domain identifiers, UTC
  instants, explicit unique constraints, foreign keys within each domain and
  transactions for multi-row state changes. Keep private evidence separate from
  artwork in object storage. Store object keys and metadata in PostgreSQL.
  Redis may cache disposable projections. Never require a cache to reconstruct awards.
- **HTTP.** Paths below are relative to /v1. Use JSON, opaque cursor pagination,
  bounded page sizes, stable sort order, idempotency keys for repeatable commands
  and version checks on edits. Return a stable error code and request ID. Test
  invalid input (422), unauthenticated access (401), forbidden actions (403),
  hidden resources (404), stale updates (409), throttling (429) and dependency
  outages (503). Limit private responses to their owner or explicitly scoped staff.
- **Operations.** Separate environment credentials, databases, buckets, queues and
  callback URLs. Redact secrets and raw evidence from logs. Track request errors,
  latency, queue age and failed jobs by module. Require migration rehearsal,
  backup restoration and rollback tests before deployment. Set retention and
  deletion deadlines for each data class before accepting real personal data.

## M01 · Identity and sessions

**Switches** — `identity.signup`, `identity.email`, `identity.google`, `identity.phone`,
`identity.recovery`. Session validation protects all private operations.

**Rules** — One account can hold fan and artist profiles. Email is mandatory and
verified. An optional phone cannot be used until verified. Keep the previous
contact active until the replacement is verified. Google login and YouTube
authorization are separate. Approved in revision 12, user sign-up and sign-in
use one-time email codes or Google. CampusCharts has no user passwords.
Bind Google to issuer and subject. A matching email alone cannot silently merge
accounts. Require recent authentication for linking, unlinking and contact changes.
Keep a usable sign-in route when disconnecting Google.

**Records and API** — Account, verified contacts, external identity, challenge
(purpose, digest, expiry, attempts, used time), session (token digest, device label,
creation, last use, expiry, revocation). POST /auth/challenges, POST /auth/verify,
GET /auth/google/callback, GET /me/sessions, DELETE /me/sessions/{id},
POST /auth/logout and POST /auth/recovery. Issue AccountActivated once.
Use a transactional delivery channel separate from optional inbox notifications.

**Checks** — Expired, replayed and wrong-purpose codes fail. Two concurrent
confirmations create one account. A rejected phone leaves email usable. Recovery
via phone still verifies the replacement email. Logging out another device
invalidates its next request. Disabling Google preserves email access.

**Email OTP defaults** — Adopted provisionally in revision 13. Issue six-digit
codes valid for five minutes. Allow five incorrect attempts per code. Require
60 seconds between sends and limit each email to five requests per hour.
A resend invalidates the previous code. Successful verification consumes the code.

**Account uniqueness and Google** — Adopted provisionally in revision 14.
Each email and each verified phone number belongs to at most one account.
Allow one linked Google identity per account. A trusted Google email verification
satisfies the email check without another OTP. For an existing OTP account,
authenticate the owner through the existing account before linking Google.
Disconnecting Google preserves verified email sign-in.

**Sessions** — Adopted provisionally in revision 15. Access tokens last 15 minutes.
Rotate refresh tokens on every refresh. Expire sessions after 30 days of inactivity
or 90 days from creation, whichever comes first. Allow five concurrent devices.
Prompt the owner to remove an existing device before admitting a sixth.
Notify the owner on new-device sign-in. Support remote logout for one device
and logout from all devices. Successful recovery revokes all existing sessions.

**Recovery and contact changes** — Adopted provisionally in revision 16.
Recover through a verified email or verified phone. If both are inaccessible,
route the case to manual support review. Verify a replacement email before
switching and notify the previous email address of the change. Verify a new
phone number before replacing the existing one.

**Security controls** — Adopted provisionally in revision 17. Two-factor
authentication (2FA) is optional for users and mandatory for administrators.
Support authenticator apps and issue ten single-use backup codes upon 2FA setup.
Enable suspicious login detection and login attempt rate limiting. Require
fresh authentication for sensitive changes. Send mandatory security notifications.
Show owners the last 90 days of security activity and log authentication events
for audit. The activity window does not set audit log retention.

**Phase 4** — See [implementation defaults](decisions/004-identity.md) for Google
trust, device labels, activity and delivery. Manual support evidence, audit
retention and production provider provisioning remain open.

## M02 · Profiles, privacy and account lifecycle

[Phase 5 implementation and remaining dependencies](modules/profiles-membership.md) · [ERD](database/profiles-membership.md)

**Switches** — `profiles.fan`, `profiles.artist`, `profiles.media`.

**Account policies** — Adopted provisionally in revision 18. Fan is the default.
An account may add one artist profile during onboarding or later and can return
to fan-only access. Artists retain all fan features and their library on the same
account without switching profiles. Fan profiles are private and artist profiles
are public. Revision 20 supersedes the naming and country fields in revisions
18–19. Each account has one unique username. For artists, this is their actual
artist name. There is no separate display name or stage-name field for either role.

**Eligibility and privacy** — Revision 25 defers student verification. Artists
select an institution themselves. No student proof is required for chart eligibility.
Fields marked for verification below are future requirements only. Omit them
from MVP onboarding. Artists can still optionally supply and display a full name.

| Field | Fan | Artist |
|---|---|---|
| Username (labelled Artist name for artists) | Required | Required, unique and public |
| Full name (legal name) | Optional, private | Required for verification, private by default, optional profile display |
| Verified email | Required | Required |
| Phone number | Optional, verify if supplied | Optional, verify if supplied |
| Profile picture | Optional | Optional |
| Cover image | — | Optional |
| Date of birth | Optional | Required for verification |
| Gender | Optional | Optional |
| Institution | Optional | Required |
| Department | — | Optional |
| Matriculation number | — | Required for verification |
| Graduation year | — | Required for verification |
| Biography | Optional | Optional |
| Primary music genre | — | Required |
| Secondary genres | — | Optional |
| Favourite genres | Optional | Optional |
| Social media links | — | Optional |
| Streaming platform links | — | Optional |
| Country | Nigeria (automatic) | Nigeria (automatic) |

Show the artist's username, preserving their chosen capitalization, on profiles,
charts, song credits, search results and awards. Under revision 23, compare
both names case-insensitively and preserve entered capitalization for display.
Only the artist name must be unique. Multiple people may share a full name.

The artist controls **Show full name on my profile** (off by default). Only
include the full name in the public artist profile response when enabled.
Invalidate cached profile views when this setting changes. Keep contact details,
dates of birth and matriculation numbers private. Only authorized verification
staff may inspect submitted documents through M04. Keep fan preferences,
activity, libraries and sessions private. Apply artist visibility controls for
department, biography, external links and medals across public profiles, search,
exports and caches.

**Validation and customization** — Revisions 20–23. The artist chooses their
unique public username independently of their full name. For example,
Tobi Grey may choose `tobsg`. Show `tobsg` on charts, credits and profiles.

| Field | Rule |
|---|---|
| Username | 2–40 characters. Allow letters including accented letters, numbers, underscores, periods, spaces, apostrophes and hyphens. Reject emojis and consecutive spaces. Enforce case-insensitive uniqueness across accounts and protect reserved names. |
| Renaming | One change every 30 days. Reserve the previous username for 30 days against claims by others. |
| Public artist URL | `campuscharts.com/@username`, for example `/@tobsg`. Use reversible URL encoding where needed. Never generate a separate slug or append a suffix. Fan profiles remain private. |
| Biography | Up to 500 characters |
| Profile picture | Up to 5 MB, 1:1 crop |
| Artist cover | Up to 10 MB, 3:1 crop |
| Images | JPEG, PNG or WebP. Resize and compress automatically. |
| Genres | Up to three secondary genres and five favourite genres |
| Links | Up to five social media links and one streaming profile per supported platform. Song versions remain separate. |
| MVP country | Default to Nigeria (NG) for all accounts. No country picker. Reject conflicting country values. |

**Records and API** — Permanent account and artist UUIDs. Store the original
username, a case-insensitive unique lookup key and dated reservations. If the
username is taken, ask the artist to choose another. Reference
UUIDs for follows, chart history, badges, songs and analytics so renames preserve
all relationships. Store genre, bio, media references, visibility settings and
deletion request on the appropriate records.
GET/PATCH /me/profiles/{role}, POST /me/profiles/artist, POST /me/media,
GET /artists/{id}, DELETE /me. Validate image bytes and dimensions, strip metadata,
publish approved derivatives only. Emit ProfileChanged and AccountDeletionRequested.

**Checks** — Cancelled image edits preserve the previous image. A second artist
creation cannot duplicate a profile. Restoration cancels pending deletion.
Record permanent cleanup completion across modules, including disabled consumers.

**Deletion** — Adopted provisionally in revision 16. Require fresh authentication
to confirm deletion. Hide the public profile immediately and allow restoration
during the 30-day grace period. At permanent deletion, revoke external platform
connections and preserve historical chart positions with anonymized attribution.

### M02 policies adopted provisionally in revision 24

**Artist-to-fan conversion** — Hide the public artist profile, archive published
songs and keep followers inactive. Reserve the artist name for that account
while inactive. Retain chart positions, medals, achievements, analytics and the
fan library. Student verification remains valid until its existing expiry.
Allow reactivation after 30 days. Conversion does not start account deletion.

**Artist name changes** — Allow one change every 30 days. Reserve the old
name and redirect its URL to the current profile for 30 days. Never bypass
profile visibility via a redirect. Expire the redirect before releasing the
name. Keep previous names internally, retain followers and achievements, and
send a rename notification to followers through M12. Render the current name
on historical chart entries via the artist UUID. Leave published scores, ranks,
dates and institution snapshots intact. Permanent deletion still anonymizes attribution.

**Verification indicators** — Hide the student indicator in the MVP.
The system controls and can revoke each indicator.
They describe current status separately from repeatable achievements.

| Indicator | Meaning |
|---|---|
| Student verified | Confirmed student status |
| Artist verified | Confirmed artist identity |
| Official institution | Confirmed institutional account |
| Staff | Authorized CampusCharts staff |

**Artist privacy defaults** — Apply these settings to public artist profiles.
Private fan libraries, activity and verification evidence remain protected.

| Default | Controls |
|---|---|
| On | Institution, medals, follower count, streaming links, social links, biography, profile sharing, search engine indexing |
| Off | Full name, department, following list, online status, recent activity |

**Profile completeness** — Show artists a progress indicator. Count each
criterion once, regardless of how many links are added. Completion has no
effect on chart scores, eligibility or tie-breaking. External links remain optional.

| Criterion | Weight |
|---|---:|
| Artist name | 15% |
| Profile picture | 15% |
| Biography | 10% |
| Institution | 15% |
| Primary genre | 10% |
| Student verification (future only) | 20% |
| Cover image | 5% |
| Social media link | 5% |
| Streaming platform link | 5% |
| Total with verification | 100% |

For the MVP, omit the student criterion entirely. Proposed calculation:
divide earned points by the 80 available points and display as a percentage.
Completing every available field must show 100% without M04.

**Moderation** — Accept reports of inappropriate names, impersonation and
offensive images through M14. Protect reserved usernames and prevent repeated
abusive edits. Authorized staff can suspend and reinstate profiles. Maintain
an administrative history of changes and decisions through M15.

**Storage and updates** — PostgreSQL holds profile UUIDs, dedicated privacy
records and profile change history. Start with PostgreSQL full-text search.
Use Redis for profile caching only when needed. Store profile images and covers
in Cloudflare R2, optimize them server-side and serve derivatives through a CDN.
Clean up deleted images in a background worker. Use PATCH for partial edits
with optimistic locking. Reject stale versions without overwriting newer edits.

**Implementation default** — Require fresh authentication for restoration.
**Details still open** — Decide which
archived releases return on artist reactivation, and what hiding institution on the
profile means for public institution charts and discovery.

## M03 · Institution membership

**Switches** — `institutions.directory`, `institutions.membership`.

**Rules** — The MVP covers Nigerian institutions only. Nationwide
charts cover Nigeria. Country scope does not establish a citizenship requirement.
Public search by name, initials and aliases. Separate fan affiliation
from self-declared artist membership. A transfer closes the previous dated membership
when the new one takes effect. Retiring an institution preserves its history.

**Records and API** — Institution, alias, approved domain, membership
with effective dates. GET /institutions, GET /institutions/{id}, POST /me/transfers.
Emit MembershipChanged without waiting for M04. Never label a selection as verified.

**Checks** — No overlapping active primary artist memberships. A transfer never
moves an old award. Disabling directory search preserves membership lookups
needed for existing authorized workflows.

**Revisions 26 and 28** — See [membership policies](campus-catalogue.md).
One active declared institution and a 90-day artist transfer cooldown.
Freeze affiliation per competitive period. Alumni assignment remains open.

## M04 · Student verification

**Deferred under revision 25.** The following proposals apply only to a future
release. Exclude all M04 routes, jobs, data collection, prompts and dependencies
from the MVP. Account email verification in M01 remains mandatory.

**Switches** — `verification.requests`, `verification.email`, `verification.documents`,
`verification.review`. Requires identity and institution records.

**Rules** — Proposed verification by approved institutional email or restricted
manual review. Submitted → in review → approved, rejected or changes requested.
Approved evidence may expire or be revoked. Appeals create linked cases.
Only reviewers may decide. A platform identity cannot satisfy student verification.

**Records and API** — Applicant, institution, method, evidence reference, status,
decision reason, reviewer, timestamps and validity interval. POST /me/verifications,
GET /me/verifications/{id}, POST /me/verifications/{id}/appeals,
POST /staff/verifications/{id}/decisions. Emit VerificationApproved or
VerificationRevoked. Use short-lived evidence access and log each inspection.

**Checks** — Wrong institution, expired evidence and self-approval fail. Reviewer
outage leaves cases pending. Unavailable eligibility blocks new submissions.
Renewal preserves previous decisions and never rewrites published history.

**Decide** — Accepted evidence, document retention, renewal cadence, graduation
rules, appeal deadlines and treatment of existing releases after expiry.

## M05 · Music catalogue and release review

[Phase 6 implementation and remaining scope](modules/music.md) · [ERD](database/music.md) · [Release workflows](architecture/music.md)

**Switches** — `music.public`, `music.drafts`, `music.submissions`, `music.review`, `music.artwork`, `music.scheduling`, `music.cleanup`.

**Rules** — One canonical song ID across edits and providers. Store title,
primary artist, ordered featured credits, genre, release date and explicit flag.
Allow incomplete drafts. Require complete metadata at submission. Student
verification is not an MVP dependency for submission, review or publication.
Draft → in review → published or changes requested. Allow withdrawal before a
decision, resubmission after edits and archival. Keep the approved revision public
during review. No external account is compulsory. Publication never awards points.

**Records and API** — Song, revision, credit, submission, review and published
revision pointer. POST /me/songs, PATCH /me/songs/{id}, POST /me/songs/{id}/submit,
POST /me/submissions/{id}/withdraw, POST /staff/submissions/{id}/decisions,
GET /songs/{id}. Emit ReleasePublished or ReleaseArchived.

**Checks** — Stale review cannot replace a newer decision. Pending edits and
unapproved links stay private. Archival removes discovery entries without
destroying past chart positions. Provider outages permit manual entry.

**Future audio arts** — Music remains the MVP scope. Consider spoken-word poetry
and other audio art forms in later releases. Proposed design: reuse creator
credits, media, rights, review and publication workflows, with type-specific
metadata and eligibility. Poetry should not require music-specific identifiers
or automatically enter music charts. Hosting and separate charts remain open.

**Revision 26** — See [adopted catalogue policies](campus-catalogue.md)
for credits, versions, review, scheduling, rights, storage and feature defaults.
Future audio arts are an extension point. Music is the only launch category.

## M06 · Provider connections and track links

[Phase 7 implementation and limits](modules/integrations.md) · [ERD](database/integrations.md) · [Sequences](architecture/integrations.md)

**Revision 27** — See [adopted integration policies](integrations-engagement.md)
for the `integrations.*` switches. Music upload and outbound distribution are
future proposals and remain disabled.

**Rules** — A connection proves control of a provider account. A recording link
identifies a track. Neither grants a chart advantage. The artist may paste a
supported link or select an imported track, review metadata, then confirm the
canonical song. Require manual review when ownership is unclear.

| Provider | Proposed launch scope | Fallback |
|---|---|---|
| YouTube / YouTube Music | Separate Google authorization, channel selection and video ID | Review Topic videos manually |
| SoundCloud | Approved account authorization and track selection | Validated public URL |
| Audiomack | Public URL until approved integration access | Manual review |
| Spotify | Link only | Show listen link without metrics |
| Apple Music | Link only with storefront and song ID | Show listen link without metrics |

**Records and API** — Store provider account ID, artist ID, grant scopes,
encrypted token reference, expiry and revocation separately from provider
recording ID, canonical URL, song ID and review history. POST /me/connections/{provider},
GET /connections/{provider}/callback, DELETE /me/connections/{provider},
POST /me/songs/{id}/links/preview and POST /me/songs/{id}/links.
Validate provider hosts and IDs, authorize callbacks once, never request provider
passwords. Provider terms, approvals, scopes and storage policies require a fresh
review before enabling each adapter. See [integration sequence](backend.md).

**Checks** — Reject wrong hosts and duplicate track mappings. An expired or
denied grant cannot authorize an import. Disconnect stops refresh jobs.
Replaying a callback cannot change ownership. Disabling all adapters leaves
manual song creation and charts functional.

Allow three authorized accounts and one public profile link per provider.
Manually review disputes and shared accounts. After disconnect, retain only
independently permissible approved links.

## M07 · Engagement and personal library

[Phase 8 implementation and remaining scope](modules/engagement.md) · [ERD](database/engagement.md) · [Workflows](architecture/engagement.md)

**Revision 27** — See [adopted engagement policies](integrations-engagement.md)
for the `engagement.*` switches. Private library actions require authentication.
Guests may browse, share public content and open listening destinations.

**Rules** — Follow, favourite, like and save are independent. Record current
relationships separately from event history. Count the first positive action per
actor, target, action and calendar year for recap purposes only. Recap exports
exclude contacts and detailed history. Outbound clicks never imply streams.

**Records and API** — Unique relationship, active state, change time, event ID,
target type and stable ID, historical institution where relevant. PUT/DELETE
/me/library/{action}/{type}/{id}, GET /me/library and GET /me/recaps/{year}.
Emit EngagementChanged only on actual changes.

**Checks** — Repeated taps cannot inflate a counter. Removing a favourite keeps
the follow. Re-adding an item does not double-count an annual milestone.
A suspended account cannot create new activity. Private libraries remain private.

Use Africa/Lagos for annual activity. Exclude guest and self-engagement from
competition. M08 decides scoring and undo effects before publication.

## M08 · Ranking and eligibility

[Phase 9 guide](modules/ranking.md) · [ERD](database/ranking.md) · [Workflows](architecture/ranking.md) · [Decision](decisions/009-ranking.md)

**Switches** — `ranking.compute`, `ranking.preview`. Requires a versioned
ruleset, eligibility snapshot and approved first-party events.

**Rules** — Rank artists and songs independently. MVP eligibility and awards
use the declared institution and require no student check. The same nationwide scores
determine institution ordering within eligible membership. Freeze eligibility and
event cutoffs per run. Only eligible CampusCharts activity can count. Explicitly
exclude provider accounts, metrics, links, notifications, award counts and
recommendation placement. Revision 28 adopts a provisional model for staging.

**Records and API** — Immutable ruleset version, input cutoff, event watermark,
eligibility decisions, exclusion reasons, component totals, candidate rank and
run checksum. POST /staff/ranking-runs and GET /staff/ranking-runs/{id}.
Emit RankingRunCompleted. Publish nothing automatically from a preview.

**Checks** — Identical inputs and rules produce identical results. Removing all
provider data changes no score or tie. Missing required inputs blocks the run
instead of treating missing data as zero. Pausing ranking preserves the archive.

**Revision 28** — [Ranking model and examples](ranking-publication.md).
Simulate and validate the provisional weights and caps before launch.

## M09 · Chart publication and archive

[Phase 10 guide](modules/charts.md) · [ERD](database/charts.md) · [Workflows](architecture/charts.md) · [Decision](decisions/010-chart-publication.md)

**Switches** — `charts.publish`, `charts.current`, `charts.history`.

**Rules** — Publish an approved run atomically for an artist or song chart,
scope, cadence and date interval. Keep permanent edition IDs and historical
institution snapshots. Weekly, monthly and yearly histories compare only the
preceding edition of the same series. Distinguish debut, re-entry, missing
placement and unknown earlier history. Historical peaks stop at the requested date.

**Records and API** — Series, edition, revision, published timestamp, ranked
entries and correction log. POST /staff/editions/{id}/publish, GET /charts,
GET /charts/{id}/editions and GET /editions/{id}. Emit EditionPublished once.
The current badge worker expects placement rows. Delivery v1 exposes those rows independently. M10 consumes the current official revisions.

**Checks** — Duplicate publication cannot mint a second edition. Readers never
see half a chart. Worker downtime cannot prevent publication. A correction
references the original edition and triggers explicit award reconciliation.

**Revision 28** — [Publication and correction policies](ranking-publication.md).

## M10 · Awards and badge history

[Phase 11 guide and switches](modules/badges.md) · [ERD](database/badges.md) · [Workflows](architecture/badges.md) · [Decision](decisions/011-award-replay.md)

**Rules** — See the [70 adopted definitions and policies](badges-proposal.md) and [initial 25](backend.md#badge-catalogue-and-award-rules).
Persist each occurrence. Group by recipient, code and historic institution scope.
Preserve date, edition and revocation reason. Rank one, two and three are exact
positions. A weekly artist breakthrough requires a gain of at least ten.
The initial streak rule awards every eight uninterrupted appearances.
Fan goals include lifetime, per-artist, annual and repeating streak awards.

**Records and API** — Existing definition, placement, award and collection view.
GET /badges, GET /me/badges, GET /artists/{id}/badges,
GET /songs/{id}/badges and POST /staff/awards/{id}/revoke.
Consume EditionPublished and eligible fan milestones. Emit BadgeEarned once per
occurrence after commit. Honor visibility preferences on every public read.

| Input | Expected collection |
|---|---|
| First place in three different nationwide weekly artist editions | Weekly champion ×3 with three dates |
| Same delivery repeated, including after worker restart | Still ×3 |
| One institution win plus one monthly nationwide win | Two separate entries, weekly nationwide still ×3 |
| One of the original three revoked with reason | Weekly nationwide ×2, original evidence retained |
| Two different songs by the same artist win in different weeks | Separate song awards, no automatic artist award |
| Weekly positions improve from 11 to 1 on appearance eight | Gold, breakthrough and streak can coexist |
| First appearance at number one | Gold and qualifying debut milestones, no movement award |

**Revision 29** — Verification indicators reflect current status separately
from earned trophies. Apply the adopted repeat, correction and appeal rules.

## M11 · Institution pages and discovery

[Phase 12 guide](modules/discovery.md) · [ERD](database/discovery.md) · [Workflows](architecture/discovery.md) · [Decision](decisions/012-discovery.md)

**Switches** — `discovery.institutions`, `discovery.search`, `discovery.recommendations`,
`discovery.history`. Public browsing requires no account.

**Rules** — Search published titles, credits, artists, genres and institution
names or initials without accent sensitivity. Filter by institution and genre.
Use published editions for champions and movement. Rising artists need positive
nationwide gains and a position in both weeks. Keep recent releases distinct from
chart entries. Personalized recommendations cannot change competitive scores.

**Records and API** — Rebuildable search index, institution projections and up to
five distinct recent queries per opted-in user. GET /explore, GET /search,
GET /institutions/{id}/highlights and DELETE /me/searches. Consume changes to public
profiles, releases, membership and published editions.

**Checks** — Suppress archived songs even if indexing is delayed. Pausing
history hides saved searches and stops new entries. Clearing removes them.
Search still works with personalization off. A missing chart section cannot hide
available institution information.

**Revision 30** — Apply the [discovery policies](discovery-notifications-review.md).

## M12 · Notifications

[Phase 13 guide](modules/notifications.md) · [ERD](database/notifications.md) · [Workflows](architecture/notifications.md) · [Decision](decisions/013-notifications.md)

**Switches** — `notifications.inbox`, `notifications.delivery`,
`notifications.preferences`. Authentication codes have a separate delivery path.
Mandatory security alerts remain active when optional notifications are muted
or the inbox is disabled (revision 17).

**Rules** — Separate fan and artist inboxes. Both receive relevant chart and
achievement alerts. Fans may receive followed-artist news. Artists may receive
rank, release, ownership updates and future verification alerts when M04 launches. Support read toggles, unread
counts and mark-all-read through a supplied cutoff. Muting applies prospectively.

**Records and API** — Recipient, role, topic, source event, target, created and
read times, preference version and delivery attempt. Unique per event, recipient,
role and topic. GET /me/notifications, PATCH /me/notifications/{id},
POST /me/notifications/read-all and PATCH /me/notification-preferences.

**Checks** — Retry delivers once. A fan cannot read the artist inbox by editing
a URL. Opening a removed target gives a safe fallback. Messages arriving after
the mark-all cutoff stay unread. Turning delivery off preserves previous alerts.

**Revision 30** — Apply the [notification policies](discovery-notifications-review.md).
In-app and transactional email launch first. Push remains deferred.

## M13 · Artist analytics and provider reporting

[Implemented Phase 14 scope, gates and remaining work](modules/analytics.md).

[Adopted M13–M15 policies](analytics-moderation-admin-review.md). Revision 31.

**Switches** — `analytics.collect`, `analytics.reports`, `analytics.export`,
`analytics.providers`. Each provider also requires its own enabled adapter.

**Rules** — Private first-party reports compare 7 days, 28 days or 12 weeks
with the preceding equal window. Show daily or weekly buckets respectively.
Report net and total followers at artist level, institution distribution, song views,
positive reactions, saves and destination clicks. Provider reports stay separate
by service, metric, source and timestamp. No combined performance total.

**Records and API** — Aggregated buckets by artist, song, institution and destination,
coverage intervals and independent provider observations with nullable value,
availability reason and observed time. GET /me/analytics, POST /me/analytics/exports,
GET /me/songs/{id}/provider-stats. Enforce ownership for each request.

**Checks** — Untracked periods, pre-release dates and hidden likes return
unavailable. A measured zero stays zero. CSV matches the selected report and
contains no fan identities. Disabling collection marks the coverage gap.
A provider outage leaves all first-party reporting intact.

**Revision 31** — Suppress breakdowns below 10 distinct people. Permit confirmed
co-primary artists to access only their shared song report. Target 15-minute
preliminary updates. Keep detailed events up to 90 days and aggregates 24 months.

## M14 · Reports, moderation and appeals

[Phase 15 implementation, switches and remaining work](modules/moderation.md).

**Switches** — `moderation.reports`, `moderation.review`, `moderation.appeals`.
Enforcement of existing restrictions remains part of authorization.

**Rules** — Accept attribution, wrong-link, impersonation, rights and suspicious
activity reports. Submission alone cannot alter ownership, release status or
rank. The core lifecycle is received → triaged → investigating → resolved or
dismissed. Link appeals to an independent reviewer and the original decision.

**Records and API** — Case, reporter, target, restricted evidence, assigned
reviewer, decision, rationale, sanction duration and appeal. POST /reports,
GET /me/reports/{id}, POST /me/appeals, POST /staff/cases/{id}/decisions.
Emit ModerationDecisionRecorded. Route corrections to the domain owner.

**Checks** — Protect reporter identity. A second decision on a closed case
cannot duplicate sanctions. Pausing intake cannot remove an active suspension.
An appeal cannot silently rewrite chart or award history.

**Revision 31** — [Moderation policies](analytics-moderation-admin-review.md)
allow limited anonymous safety tips, independent appeals and proportionate
sanctions. High-impact decisions require independent approval.

## M15 · Staff administration and audit

[Phase 16 implementation, deployment ceremony and remaining work](modules/staff.md).

**Switches** — `staff.access`, `staff.roles`, `staff.audit.read`,
`staff.operations`. Audit writes are mandatory for privileged changes.

**Rules** — Grant scoped permissions for verification, music review, institution
management, publication, support and moderation. Require 2FA for administrators
under revision 17 and stronger authentication
for privileged sessions. Forbid self-approval and direct table edits through the
admin API. Use each domain's authorized commands. Start with deployment-controlled
switches, with no public endpoint for changing configuration.

**Records and API** — Staff identity, role grant, scope, expiry and append-only
audit entries with actor, target, action, outcome, reason and request ID.
GET /staff/roles, POST /staff/grants, DELETE /staff/grants/{id},
GET /staff/audit. Exclude credentials and raw verification evidence.

**Checks** — Revoked grants stop working immediately. A music reviewer cannot
publish charts. Failed audit persistence blocks privileged changes. Disabling
staff access leaves public reads available. Reviewers cannot assign themselves
additional privileges.

**Revision 31** — [Staff policies](analytics-moderation-admin-review.md)
require one-time owner bootstrap, independent approval of high-impact actions,
15-minute idle and eight-hour absolute staff sessions, and time-limited emergency
access. Scope verification tools to a future M04 release.

## Review sequence and release criteria

1. Review M01–M03 and minimum M15 permissions. Defer M04 to a later release.
2. Review M05–M07 with attribution, ownership and M14 review authority.
3. Approve M08 rules with worked examples before ranking. Review M09–M10
   together using the same historical fixtures and a corrected edition.
4. Review M11–M13 and outstanding staff and moderation workflows.
5. Before a staging release, exercise modules individually disabled, required
   dependencies unavailable, worker replay, data cleanup, migration rollback
   and backup restore. Agree measurable availability, latency and recovery targets.
   Use synthetic accounts and isolated provider credentials until approved.

A module is ready to implement when its decision questions are resolved or
explicitly deferred outside scope, dependencies and contract examples are agreed,
data retention and permissions are defined, and acceptance cases can be automated.
