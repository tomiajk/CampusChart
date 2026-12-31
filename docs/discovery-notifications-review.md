# M11 and M12 · Discovery and notification policies

17 December 2026 · Provisionally adopted in [revision 30](requirements.md).
These are requirements. API paths remain subject to contract review and
operational targets require staging tests. Deferred features remain off.
Use Africa/Lagos for product periods and UTC for stored instants.

## M11 · Explore, search and institution pages

See the [Phase 12 guide](modules/discovery.md) for implemented staging behavior and remaining work.

### 11.1 · Access and navigation

Guests and signed-in members can search, browse and share eligible public items.
Require sign-in for personal actions and return to the intended destination.
Support /explore, /search, /institutions, /institutions/{slug}, /genres/{slug},
/@{artistName} and /songs/{id}. Preserve query, filters, pagination and scroll
on Back. Shared links carry only public selections. Keep personal feeds private.

### 11.2 · Explore layout

With no query show search, recent queries where enabled, popular destinations,
official weekly leaders, Rising Artists, new releases, emerging artists,
institutions and genres. Signed-in users can also see For You and Following.
Show up to 10 items per section, a full-list link and no empty carousels.
On the main feed prefer distinct items and at most two tracks per primary artist
per section. Never truncate an official edition using diversity rules. Support
low-data images, keyboard navigation and accessible text for movement indicators.

### 11.3 · Visibility and eligibility

Only active public artists, published songs and approved institutions are
discoverable. Artists without music can be found by name. Require at least one
public song for music recommendations. Hide fan accounts, private fields,
drafts, archived or restricted songs, pending edits, unauthorized links and
unreleased music. Use the last approved revision. Check current visibility at
response time even when search or cache is stale. Respect explicit-content
filters on cards, imagery, suggestions and previews. Public chart positions
are never reordered by preferences. Use a restricted placeholder when necessary.

### 11.4 · Search

Search current artist names, titles, approved primary and featured credits,
genre, institution name, initials and aliases. Include secondary tracks.
Do not index private legal names, email, matriculation numbers, private queries
or unapproved metadata. Keep optional full names confined to artist profiles.
Normalize case, accents, whitespace and common punctuation for retrieval only.
An exact @username takes precedence and profile routing preserves distinct names.
Order exact matches, prefixes, all words, partial matches, then typo suggestions.
Prefer direct title/name matches over credit-only matches within a tier.
Use stable normalized name then UUID ties. Typo tolerance starts at four
characters. Do not auto-redirect a fuzzy match. Offer up to eight suggestions
after two characters and 250 ms of inactivity. Allow explicit one-character
searches. Limit queries to 100 characters. No history for mere keystrokes.

### 11.5 · Filters and results

Tabs for All, Artists, Songs and Institutions. Offer institution, genre,
language, release period and clean-only song filters where applicable. Combine
different filters with AND and values within one filter with OR. Include matches
through credited collaborators but count canonical songs once. Institution
membership for releases uses confirmed primary artists only. Sort by relevance,
alphabetical, newest or official rank where meaningful, with unranked items last.
Use 20 results per cursor page, maximum 50. Show applied filters and Reset all.
On zero results offer spelling suggestions, relaxed filters and missing institution
requests. Never display an outage as a genuine empty result.

### 11.6 · Institution pages

Use one identity per Nigerian institution across all locations. Show official
name, initials, state, type, approved logo, follow control, artist directory,
new songs, rising artists, artist and song leaders, movement, weeks at #1,
weekly/monthly/yearly champions and archive links. Label affiliation as
self-declared. Never imply that an institution endorsed CampusCharts.
Explicit navigation wins over saved affiliation. Fall back to nationwide
discovery for visitors without an institution. Never change membership by browsing.
A transfer updates current directories on its effective date. Past results use
the frozen institution. Shared songs appear once for each represented institution.
For fewer than three eligible entries show participants without official podiums.
A hidden institution field disappears from profile and recommendation explanations.
Exception for competitive participation. Published chart affiliation and public institution listings
remain visible. Explain this before an artist opts into competition.

### 11.7 · Discovery lists

- Official leaders always use the latest published M09 edition and show period,
  scope and correction status. No live positions or provisional counts.
- Rising Artists requires positive nationwide rank movement across the last
  two consecutive official weekly editions. Sort by gain, then current position.
  A move from #32 to #9 gains 23. Exclude debuts, returns and unresolved gaps.
- New Releases covers original releases in the last 30 days, newest release date
  first. Break ties by publication timestamp then ID. List older music newly
  approved here under Recently Added for 14 days. No reset after metadata edits.
- Emerging Artists covers artists within 90 days of their first approved release
  on CampusCharts, with no prior nationwide weekly Top 10. Rotate daily across
  institutions using a stable daily seed. No pay-to-play or mandatory streaming link.
- Genre pages use managed primary and secondary genres. Show discovery lists,
  not official genre rankings. Treat poetry and other categories as deferred.

### 11.8 · Trending searches and abuse

Launch with clearly labelled editorial suggestions until volume is sufficient.
Use approved public entities selected after a search, never raw typed queries.
Count one eligible account per entity per rolling 24 hours, requiring at least
20 distinct eligible accounts nationwide or 10 locally. Exclude guests, self
activity, automation, quarantined events and paused search history. Sort by
distinct count, then stable entity ID. Refresh hourly and show at most ten
without counts. Recheck visibility before serving. If thresholds fail, hide the
section or label a separate editorial selection. Never score these signals in M08.

### 11.9 · Personalization

Use transparent internal rules initially. Candidate artist score out of 100:
35 for a favourite or liked primary genre, 25 for matching selected institution,
20 for a confirmed collaboration with a followed artist, 15 for a release in
the last 30 days and 5 for an emerging artist. Each component contributes once.
A genre match plus institution and recent release gives 75. This score orders
recommendations only. Use a stable daily tie order. No providers, payment,
sensitive fields or individual fan identities. Give a short safe explanation.
Exclude self, already followed artists from discovery suggestions, blocked,
muted and dismissed content. Following is separate and chronological.
Offer Not interested for 30 days with undo and reset. A permanent mute is
separate. Disabling personalization removes individual signals immediately.
With no usable signals offer general discovery, new releases and rotating picks.
Limit repeated exposure without changing exact search or official rankings.

### 11.10 · History and privacy

Keep the last five distinct submitted or opened queries, newest first.
Signed-in history synchronizes across devices with a 90-day maximum.
Guest history stays in the current session only. Pause hides and stops writing
history. Clear or remove entries across devices. History can be cleared while
paused. Keep search history, personalization and recent activity controls
independent. Follow M07 limits of 50 recent views and 50 opened tracks.
Do not send private search terms to provider adapters, shared caches or logs.
Mute affects suggestions and alerts. Hide blocked targets in personal results
but retain a reporting route and public chart integrity.

### 11.11 · Editorial placement and administration

Editors can curate visible items with a reason, placement, start and end time,
preview and audit entry. Require another editor to approve placement. Default
maximum seven days, then automatic expiry. Label Editor's Picks. Disable paid
placement for MVP. Future sponsored cards must be labelled, separately positioned
and excluded from official rankings and organic calculations. No manual editing
of search popularity, movement or score. Removal or suspension overrides placement.

### 11.12 · Technical boundaries and acceptance

Use PostgreSQL full-text indexes, normalized lookup fields and optional trigram
matching. Rebuild projections from public profiles, releases, memberships,
taxonomy and published editions. Store history, dismissals, editorial placements
and aggregated trends separately. Use cursor pagination and optional Redis only
where measured. Public cache up to five minutes with event invalidation and
fresh visibility checks. Never share personalized responses. Provisional staging
targets are p95 search under 300 ms and public Explore under 500 ms at a
documented test load. Index approved changes within one minute. Suppress unsafe
content immediately. Fall back to basic search or clearly labelled unavailable
sections on dependency failure. Track zero-result rates, response times, stale
hits and clicks in aggregate.

Suggested GET /v1/explore, /v1/search, /v1/search/suggestions,
/v1/institutions/{id}/highlights, /v1/genres/{id}, /v1/me/recommendations,
DELETE /v1/me/searches and POST /v1/me/dismissals. Under discovery.* independently
enable search, suggestions, institutions, genres, filters, releases, rising,
emerging, following, recommendations, history and editorial. Gate trends by
volume. Keep sponsorship, machine learning and external search services off.

Test exact accented names, collisions, a secondary track found via featured
credit, combined filters, stale indexes after archive, cross-institution releases,
private profile fields, empty history, muted recommendations, shared URLs and
unchanged competitive ordering when every discovery feature is disabled.

## M12 · Notifications

See the [Phase 13 guide](modules/notifications.md) for implemented staging behavior and remaining work.

### 12.1 · Recipients and channels

Guests have no personal inbox. Keep Fan and Artist tabs with independent
unread counts, preferences and history in one account. The bell shows the active
tab only, capped visually at 99+. Account alerts have one shared record available
from either view, with a separate account indicator. Staff operations use a
separate scoped queue. Hide artist-only detail during fan-only conversion.
Do not duplicate a message for a user who is both fan and artist.

Launch with in-app delivery and transactional email. Keep email OTP and recovery
challenges separate from the inbox. Support optional verified-phone recovery
through M01. Defer browser and mobile push, SMS notifications, WhatsApp,
promotional campaigns and marketing. No private content in public caches or
future lock-screen previews by default.

### 12.2 · Notification matrix

| Event | Audience | In-app default | Email default |
|---|---|---|---|
| New device, suspicious sign-in, credential, 2FA, recovery, provider security and deletion changes | Account | Mandatory record | Mandatory immediate |
| Ordinary account or profile updates | Owner | On | Off |
| Weekly nationwide and relevant institution charts | Both | On, grouped | Off |
| Monthly and yearly published charts | Both | On | Off |
| Rank, debut, re-entry, new peak, podium, #1, exit | Artist | On, edition summary | Off |
| Material corrections and dispute decisions | Affected owner | On | On |
| Followed artist releases and major achievements | Fan | On | Off |
| Followed genre and additional institution highlights | Fan | Optional digest | Off |
| Artist, song and fan awards including repeated medals | Recipient | On, grouped | Off |
| Significant progress, streak reminders | Recipient | Off | Off |
| Submission received, review started, scheduled, published, archived | Artist | On | Off |
| Changes requested, rejection, approval, publication failure | Artist | On | On |
| Collaboration invitations, responses and expiry | Credited artist | On | Invitations on |
| Link review, imports, grant expiry, broken links and reconnection | Artist | On | Action required only |
| Ownership disputes, restriction, takedown, sanctions and appeals | Affected owner | On | On |
| Transfer status, missing institution request | Applicant | On | Off |
| Draft deletion reminder | Artist | On, 14 days before | On |
| Weekly analytics | Owner | Optional | Off |
| Annual recap availability | Owner | On | Off |
| Product announcements and recommendations | Relevant users | Off | Off |
| Student verification alerts | Deferred M04 | Off | Off |

Individual likes, saves, listening actions and fan identities never generate
named artist alerts. No notice to someone who is blocked or muted. No
unpublished rank notifications. A review status update remains visible on
the source record even if an ordinary notification is muted.

### 12.3 · Preferences and quiet hours

Use topic × role × channel preferences, per-follow overrides, digest frequency,
timezone, quiet hours, pause and reset. Optional topics can be muted. Only
mandatory security notices bypass opt-outs. Never bundle marketing into them.
Check preferences both at event time and before dispatch. Do not send backlogs
on re-enabling a muted category. Existing messages remain available.
Default quiet hours 22:00–07:00 Africa/Lagos for optional external delivery.
In-app records can arrive silently. Security notices and requested codes are
immediate. Offer daily 18:00 or weekly Monday 18:00 local digests, accounting
for configurable user timezone. Chart periods always remain Africa/Lagos.

### 12.4 · Priority, grouping and limits

Security first, then time-sensitive decisions, release and competition results,
then discovery. Send security notices immediately and coalesce identical retries
without hiding distinct security events. Create action-required records promptly.
Bundle ordinary notifications for ten minutes. One chart summary per recipient,
role and publication batch includes positions, movement and awards. Distinguish
subsequent material corrections. Use a single release notice per follower per
canonical publication even if multiple followed artists share credit. Reposting,
metadata edits and new provider links never trigger another new-release blast.
Group multiple releases and large award batches with links to individual records.

After three immediate followed-release or milestone alerts per user per local
day, roll further ones into a summary. Limit optional digest emails to one
per selected interval. Future optional push cap is three per day. Security,
deadlines and distinct action-required notices bypass promotional caps.
Never discard the underlying inbox items because of an outbound limit.

### 12.5 · Inbox and navigation

All, Unread and optional topic filters. Group chronologically by Today,
Yesterday and Earlier. Display accessible category icon, title, concise body,
timestamp, read state and destination. Use 20-item cursor pages. Support
mark read/unread, mark all through a supplied cutoff and archive ordinary
messages. Opening marks read and resolves a typed destination with fresh
authorization. A missing or restricted item falls back to a safe explanation
and related list. Never accept arbitrary redirect URLs. Preserve position on
return. Display an actionable empty state and distinguish failed loading.

Sync read state and preferences across sessions. Delivery, read and archive
are separate states. An email open alone does not mark the inbox read.
Concurrent mark-all leaves newer messages unread. A signed-out deep link
returns to its authorized destination after authentication.

### 12.6 · Recipient safety and lifecycle

Check account, role, recipient, access, block, mute, content visibility and
expiry again before delivery. Cancel queued follower alerts after unfollow,
archive, block or loss of eligibility. A staff sanction or security warning
cannot be suppressed by muting an artist. Send contact-change warnings to
the previous verified email. Exclude codes, documents, detailed abuse signals,
private fan activity and raw credentials from notifications and logs. Use a
generic external message with an authenticated link for sensitive decisions.
Suspend ordinary messages on pending deletion and purge personal inbox data
on permanent deletion. Account security and audit retention follow M01/M15.

### 12.7 · Reliability and corrections

Use durable domain events and a transactional outbox. Snapshot eligible
recipients or reconstruct follow state at event time so late followers do not
receive old releases. Fan out in bounded batches. Deduplicate by recipient,
role, canonical event, topic and revision, with channel-level delivery keys.
Retries must not duplicate inbox records. Do not promise exactly-once email
when providers cannot confirm a prior send. Store provider message references,
reconcile ambiguous outcomes and handle bounces, complaints and invalid addresses.

Retry transient failures after 1, 5, 15, 60 and 240 minutes, respecting provider
limits. Suppress permanent failures and isolate exhausted jobs for staff review.
Alert staff promptly when critical delivery fails. Use separate auth and
security queues, never delay login behind fan notifications. Recheck expiry
before retries. Drop optional queued release announcements after 48 hours,
weekly chart alerts after 72 hours or the next publication if earlier, and
expired invitations or reminders at their deadline. Keep current decisions
visible. On correction, supersede outdated pending messages, update in-app
context and issue one distinct material correction referencing the revised
edition. Previously delivered email cannot be recalled.

### 12.8 · Retention and staff permissions

Keep 90 days of ordinary inbox history including archived items, 30 days of
delivery diagnostics and aggregated delivery metrics thereafter. Retain settings
until changed or account deletion. Source decisions, official editions and
audit records follow their owning modules. Clearing the inbox never changes
underlying awards or deadlines. Require scoped permissions, reviewed and
versioned templates, preview, test recipients, audience estimate, second approval,
scheduling, cancellation and audit records for bulk announcements. No arbitrary
staff access to private inboxes. Staging uses a mail sink or allowlisted test
recipients. Track backlog age, retries, bounces, opt-outs, duplicates and
delivery latency without storing message bodies in analytics.

### 12.9 · Contracts, switches and checks

PostgreSQL owns notifications, recipients, preferences, subscriptions, templates,
delivery attempts, digests, deduplication keys and retention markers. Record
event ID, revision, role, topic, target ID, priority, created/read/expiry times,
template version and delivery state. Suggested GET /v1/me/notifications,
GET /v1/me/notifications/unread-count, PATCH /v1/me/notifications/{id},
POST /v1/me/notifications/read-all and GET/PATCH /v1/me/notification-preferences.
Use scoped server authorization and optimistic concurrency for edits.

Under notifications.* independently configure inbox, preferences, delivery,
email, digests, charts, releases, awards, moderation, integrations, reminders
and announcements. Push and marketing stay off. Keep mandatory security,
recovery and OTP delivery independent. Disabling optional workers cannot block
publication, award grants, other services or access to opt-out controls.
Target normal-load p95 under 60 seconds for immediate inbox events and under
five minutes to enqueue a large publication batch. Measure before committing.

Test role isolation, idempotent retries, delayed jobs after an unfollow, quiet
hours, changed contacts, cross-device read state, mark-all races, multi-artist
releases, corrected medals, stale links, disabled inbox security delivery,
unavailable providers and deletion. Notification actions never affect ranking.

## Additional adopted settings from the combined review

- Explore also offers an institution section, Recently Added, new entries,
  Editor’s Picks and rotating suggestions. Search gives exact institution
  abbreviations precedence over prefix matches. Preserve public active artist
  lookup even without music. Show aggregate counts for institution artists,
  approved songs and followers. Do not claim institutional endorsement.
- Following uses chronological release, achievement, institution chart and
  followed genre events with filters and a single item per collaboration.
  Paid promotion, genre charts, artist posts and announcements remain deferred
  in this feed. Guest users return to their destination after authentication.
- Use five priority levels, from critical security and urgent action through
  important outcomes, normal updates and low-priority discovery. Send a welcome
  email, account security and deletion reminders, release decisions and
  action-required email under the matrix. Support reports, support responses,
  warnings, restoration and policy or maintenance notices. Keep optional
  campaigns off. Never identify reporters or individual fan actions.
- Group rank improvements of at least five places as significant. Breakthrough
  still requires ten. Default followed-artist alerts to Important updates,
  with All, New music only, Achievements only and Muted alternatives. Annual
  recap availability is on by default. Remember temporary pauses and quiet
  hours. Across devices use server-sent events with polling fallback.
  Inbox request maximum is 50. Proposed push and inbox search remain future.
- Independently gate Explore sections including recently added, new releases
  and suggestions. Gate notification grouping, scheduling, collaborations,
  moderation, integrations and reminders separately. Account protection and
  preference opt-outs stay available with optional features disabled.
