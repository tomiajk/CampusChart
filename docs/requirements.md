# CampusCharts product requirements

## Ranking and platform analytics · revision 1 · 16 December 2026

**Decision** — Rank artists and songs using eligible activity recorded on CampusCharts alone. This supersedes the original proposal to combine platform performance and CampusCharts activity. The same boundary applies to campus and nationwide charts for every period.

### Product rules

- A verified student artist can participate without linking any platform. Connecting more accounts or adding more versions cannot earn points, improve eligibility or break a tie.
- Candidate signals include unique fan engagement, follows, reactions and interactions with songs and artist profiles on CampusCharts. Counting rules, weights, caps, tie resolution and abuse checks are still open. The prototype uses fixed illustrative rankings.
- Keep account ownership checks separate from linking a specific recording. Group versions under one CampusCharts song. A recording does not gain extra entries for being on more platforms.
- Use external links for discovery and listening. Show permitted analytics separately by provider with source, update time and explicit hidden or unavailable states. Never treat absent data as zero. Spotify and Apple Music remain link-only.
- External counts, provider popularity, connection state and account metadata must not influence scores, ordering, tie resolution, chart movement or chart awards. Do not calculate a cross-platform performance total.

### Production acceptance checks

1. Given identical eligible CampusCharts events, changing or deleting all external statistics produces identical scores, ranks and awards.
2. With every provider offline, Go can publish the full chart from first-party data alone. The ranking worker has no dependency on provider APIs or their analytics tables.
3. Connecting, disconnecting, expiring or linking duplicate versions does not create a scored event. A change in provider activity alone never changes a chart position.
4. Chart explanations identify the source of points. The prototype labels sample data so fans can distinguish illustrative scores from live results.

### Decision history

16 December 2026 — Adopted first-party ranking after reviewing [YouTube’s guidance on derived metrics](https://developers.google.com/youtube/terms/developer-policies-guide). This product decision covers all providers. Any future exception requires a new product decision and evidence of permission for the proposed use. Keep earlier entries when revising these requirements.

## Music submission and management · revision 2 · 16 December 2026

**Decision** — A platform version, a release submission and a chart entry are separate records or states. Artist approval and platform ownership checks have different purposes. Publishing does not award points or guarantee placement.

- A verified student artist can start from a connected track, a public streaming URL, or manual entry. Metadata suggestions require confirmation. The prototype uses sample imports and manual input for unknown links.
- Keep all versions under one song. Collect a title, primary artist, featured credits, genre, date and explicit-content designation. Support partial drafts and review before submission.
- Show Draft, In review, Changes requested, Published and Archived in the artist library. Allow withdrawal before a decision and correction after feedback. In the prototype the artist can simulate reviewer decisions. Production review decisions belong to the backend and authorized reviewers.
- Keep the approved copy visible during revisions. Hide archived releases until republished. Unverified links stay out of the public release list. The three existing chart fixtures retain their chart identities.
- Accept reports of incorrect artist attribution and track links without automatically changing credits. The prototype stores reports locally.

### Acceptance checks

1. A manual draft survives a reload and can reach publication with no external link.
2. Resubmitting after feedback retains the song ID, credits and links. Publication shows the approved details on the artist page with no ranking change.
3. An archived release disappears from the public list and remains editable by its artist.
4. Link review alone never publishes a release. A pending ownership claim cannot expose the link in the public catalogue.

## Chart history and performance · revision 3 · 16 December 2026

**Decision** — Give each artist and song an edition history for both nationwide and campus charts. The prototype provides 12 weekly, 12 monthly and four yearly sample editions. These are illustrative ranges, not production retention limits.

- Compare movement with the immediately preceding edition of the same chart type, scope and period. Mark first appearances in the available archive as new and returns after a gap as re-entries. The oldest edition has no comparison.
- Display the selected position, previous position, peak, number of charted editions and number at first place. Use only editions through the selected date. Preserve gaps and distinguish unranked songs from ranked tracks by the same artist.
- Allow navigation from a chart edition into a profile and back to that edition. Show an accessible edition list alongside the comparative chart.
- Production must retain published snapshots keyed by chart, scope, period, edition and stable artist or song ID. Historical campus membership must survive profile changes. The demo uses the current sample campus for the entire archive.

### Acceptance checks

1. Every selected entry matches its detail position. Filtering by campus preserves the nationwide score.
2. A future placement cannot affect an earlier peak. Missing positions do not count as appearances or wins.
3. Returning to the latest chart works at every period boundary. Provider activity never changes the archive.

## Notifications · revision 4 · 16 December 2026

**Decision** — Give fans and artists separate in-app inboxes. Keep read state and category preferences independent for each role. The bell shows the active role’s unread count only while signed in.

- Both roles can receive weekly editions, campus charts and achievements. Fans can receive new music and milestones for followed artists. Artists can receive ranking changes, submission decisions, ownership checks and student verification updates.
- Show All and Unread views, timestamps and a clear empty state. Opening a notification marks it read and navigates to the related chart, release, profile or medals. Support individual read toggles and marking all read.
- Preferences apply to future events. Preserve earlier messages when a topic is muted. Notification activity has no effect on chart positions.
- The prototype uses local simulated actions and sample alerts. Production should deliver events to the intended account once per event and keep history across devices. Email and push delivery are outside this prototype.

### Acceptance checks

1. Refreshing the page retains unread counts and preferences. Switching roles displays the other inbox without modifying either inbox.
2. A muted category generates no new alerts, while previous messages remain available.
3. A release decision opens the correct song. A weekly or campus alert opens the relevant chart.
4. Marking all read clears the badge and shows the empty Unread view.

## Dedicated campus pages · revision 5 · 16 December 2026

**Decision** — Give each campus a public, directly accessible page. The prototype supports FUTA, UNILAG and OAU. Use the selected chart campus, then the signed-in profile campus, with FUTA as the demo fallback. Browsing another university does not change profile membership.

- Show university identity, the current sample week, leading artists and songs, chart movement and the local artist leader’s weeks at number one in the 12-week sample.
- Rising artists are campus members with positive nationwide artist rank gains over the previous week. Require a position in both weeks. This discovery list never changes the underlying charts.
- Keep new releases separate from chart placement. Show sample catalogue tracks and the artist’s approved public releases in reverse release-date order. Exclude archived releases, drafts, unpublished edits and pending URLs.
- Let visitors compare past weekly, monthly and yearly champions and open the matching chart edition for each winning artist or song.

### Acceptance checks

1. Switching campuses and reloading preserves the campus URL. Profile membership stays unchanged.
2. Leaders and champions agree with the shared chart archive. Opening a profile from the campus page selects the local comparison.
3. Publishing a release adds it only to its artist’s campus. Archiving it removes it from the campus feed.

## Explore and discovery · revision 6 · 16 December 2026

**Decision** — Expand Search into a public Explore page. Combine catalogue search with discovery so visitors can browse without entering a query. Keep recommendation ordering independent of competitive rankings.

- Search artist names, song titles, featured credits, genres and university names or initials. Support accent-insensitive matching, genre and campus filters, and artist, song or campus result views.
- Use the same published snapshots, nationwide weekly gains and release dates as campus pages. Never surface an unpublished edit, draft-only song or archived release in discovery.
- Label trending searches as samples. Keep the last five distinct submitted or opened queries, newest first. Signed-in history is stored locally with the profile. Guest history lasts for the current page session. Allow clearing the list.
- Suggest artists from the listener’s campus and genres associated with their likes and follows. Exclude followed or disliked artists and the artist’s own profile. Provide a general selection for guests.

### Acceptance checks

1. A secondary track or featured artist is searchable. Back restores the search and selected filters.
2. Campus and genre filters combine. Clearing them restores discovery. No matches offers a reset.
3. Published releases appear in search and disappear on archive. Recommendation preferences never alter chart scores.

## Fan engagement · revision 7 · 16 December 2026

**Decision** — Keep personal collections, reactions and follows independent. Saving a track or marking an artist as a favourite does not imply a public endorsement, subscription or score change.

- The fan library groups saved songs, favourite artists, liked songs, liked artists and followed artists. Removing a save or favourite leaves reactions and follows intact.
- Count the first positive action of each type per item per local calendar year. Show a dated history and genre breakdown. An outbound song link indicates a click only. Do not claim minutes listened, completed streams or external performance. The activity log begins when this feature is used and does not backdate existing likes.
- The yearly recap summarises activity to date on this device. Show the fan name, campus, top genre by activity and counts for distinct saves, favourites and follows. The image never contains contact information or the detailed activity log.
- Prototype milestones reward three songs saved, two favourite artists, follows across three campuses and five liked songs. Each milestone is awarded once across years. Record the earned date and respect the fan’s achievement alert preference. These thresholds are prototype defaults.
- Sharing is user initiated. Offer a PNG download if native file sharing is unavailable.

### Acceptance checks

1. A reload preserves collections and earned medals. Removing and re-adding a saved song does not duplicate an annual count or an award.
2. Fan actions leave first-party chart fixtures unchanged. Private activity is excluded from the public artist profile.
3. A fan can preview a recap, switch styles and export a 1080 × 1350 PNG. Empty profiles show no fabricated listening activity.

## Advanced artist analytics · revision 8 · 16 December 2026

**Decision** — Give artists an account-only view of first-party performance and a downloadable CSV. These reports support discovery and release planning. They do not define the chart formula.

- Compare the last 7 days, 28 days or 12 weeks with the immediately preceding equal-length window. Show daily samples for the two shorter windows and weekly samples for 12 weeks. Provide exact values in a table alongside the comparison graph.
- Show net follower growth, total followers, fan campus distribution, song page views, positive reactions, saves and outbound link clicks. Sort campuses by the selected metric. The audience snapshot shows the distribution at the end of the selected window.
- Let artists open a single song from the overview or its studio detail screen. Follower growth belongs to the artist. Song reports include only song activity. Preserve the selected window when switching reports.
- Count destination clicks separately from plays. Exclude external analytics, including YouTube, from all reports and score calculations. A missing period, date before release or untracked release must not be reported as zero.
- Report exports include the scope, sample dates, comparisons, campus and destination breakdowns, and the daily or weekly series. Exclude individual fan information.

### Acceptance checks

1. Every selected total agrees with the sum of its campus values. Artist and song trends match the selected time window.
2. The CSV reflects the current artist or song and period. Provider counter changes do not change any first-party totals.
3. A song with no sample events shows an unavailable message and disables export.
4. The prototype uses illustrative events ending on 14 December 2026. Production reporting requires authenticated access to the artist’s own aggregate data.

## Account management · revision 9 · 16 December 2026

Artists and fans need to keep access when contact details change and control what
appears on a public profile. The prototype keeps one local account with two views.

- Keep a verified primary email. Verify replacement details before switching.
  Phone is optional. Recovery by phone also requires verifying the new email.
  Connecting or disconnecting Google leaves the primary email unchanged.
- Save cropped profile images and artist covers on profile submission. Allow
  hiding artist medals, bio and streaming profile links independently. Pausing
  search history preserves past entries while clearing removes them.
- Fan-to-artist setup retains the library and requires student verification for
  submissions. Preview switching remains available for testing.
- Codes, Google and remote sessions are simulations. Local deletion requires
  typing DELETE and removes only CampusCharts account data. Production identity,
  session revocation and deletion must be enforced by the Go API.

Acceptance checks include cancelling image edits, rejecting wrong codes, recovering
by phone, retaining email on Google disconnect, persisting privacy choices, ending
sample sessions and preserving unrelated storage on deletion. No scoring changes.

## Staging backend and repeatable badges · revision 10 · 16 December 2026

Each backend feature must be independently switchable so maintenance and
rollouts can be isolated. Disabling a feature preserves historical data.
Badges may be earned repeatedly. Keep individual occurrences and derive the
display count so retries cannot inflate a collection. Retain historical scope.

Acceptance checks cover an unavailable catalogue with a running worker, a visible
catalogue with a paused worker, three distinct wins showing ×3, duplicate delivery,
campus separation and revocation. See [backend guide](backend.md) for initial
staging rules and proposed modules. Thresholds and additional badge types remain
open for review. External data never grants chart awards.

## Requirements review · revision 11 · 16 December 2026

Review each module's requirements before implementation to prevent unapproved
prototype defaults becoming backend policy. The [module review draft](modules.md)
lists ownership, switch behaviour, interfaces, test cases and outstanding choices.
Only reviewed decisions become binding. Check that each implemented capability
has a recorded decision, disabled-state test and agreed acceptance examples.
This revision changes the development process only.

## Passwordless user authentication · revision 12 · 16 December 2026

M01 uses email one-time codes or Google for fan and artist registration and
sign-in. This keeps onboarding simple and avoids password storage and resets.
Verified email remains mandatory. Phone is optional and requires verification
when supplied. Phone alone cannot be used for ordinary sign-in.

Acceptance checks cover signing up and returning through either method, rejecting
reused email codes, and completing both flows without a CampusCharts password.
Whether Google's email verification alone is sufficient remains open, along
with code limits, session policy and recovery rules.

## Email OTP defaults · revision 13 · 16 December 2026

Adopt provisional M01 defaults to limit guessing and repeated email delivery
while allowing retries. These limits apply to email codes only.

- Issue six-digit codes. Reject a code once five minutes have elapsed or after
  the fifth incorrect attempt, even if the next entry is correct.
- Reject resends before 60 seconds and a sixth request for the same email
  within an hour. Check both limits independently.
- Verify that resending invalidates the previous code and that successful
  verification prevents reuse, including simultaneous submissions.

## Account uniqueness and Google linking · revision 14 · 16 December 2026

Adopt these M01 policies provisionally to prevent duplicate accounts and
unauthorized linking while keeping email access independent of Google.

- Enforce one account per email and one per verified phone number. Test
  competing registrations and contact changes for the same address or number.
- Accept trusted Google email verification without an additional email OTP.
  Otherwise require email verification. Define trust criteria before implementation.
- A matching Google email cannot automatically link to an existing OTP account.
  Require authentication to that account first. Verify that a failed attempt
  neither creates a duplicate account nor changes the existing sign-in methods.
- Allow at most one linked Google account per CampusCharts account. Reject a
  second link and verify that email OTP still works after Google disconnection.

## Session management · revision 15 · 16 December 2026

Adopt these provisional M01 defaults to limit stale access while letting users
manage their own signed-in devices.

- Access tokens expire after 15 minutes. Rotate refresh tokens on each use.
  Verify that an expired access token and a replaced refresh token are rejected.
- Sessions expire after 30 days of inactivity or 90 days from creation,
  whichever occurs first. Test both boundaries independently. Refreshing
  cannot extend the absolute deadline.
- Allow up to five concurrent devices. At capacity, prompt the owner to remove
  an existing device before admitting another. Cancelling preserves all five.
  Verify that a successful new-device login triggers a notification.
- Support remote logout of a selected device and logout from all devices.
  Successful account recovery revokes every pre-existing session. Verify that
  revoked sessions fail on the next protected request and cannot refresh.

## Recovery and account deletion · revision 16 · 16 December 2026

Adopt provisional M01 and M02 rules to support recovery, give owners time to
reverse deletion and preserve published rankings after permanent deletion.

- Test recovery by verified email and by verified phone. When neither is
  accessible, route the request to manual support review.
- Verify replacement emails and phone numbers before switching. Failed
  verification leaves existing contacts intact. A completed email change
  triggers a notice to the previous email address.
- Require fresh authentication to confirm deletion. Hide the public profile
  immediately. Allow restoration during the 30-day grace period. Verify that
  a restored account is skipped when the original deletion deadline arrives.
- At permanent deletion, revoke external platform connections. Check that
  historical positions remain unchanged and attribution is anonymized.

## Additional security controls · revision 17 · 16 December 2026

Provisionally adopt these M01, M12 and M15 controls to protect account access
and ensure owners can review security events independently of optional alerts.

- Offer users optional two-factor authentication (2FA). Require it for
  administrators. Verify that administrator access fails without a second factor.
- Support authenticator apps and issue ten single-use backup codes at setup.
  Verify that a used code fails on retry, including concurrent submissions.
- Enable suspicious login detection and rate limiting for login attempts.
  Test suspicious activity and throttling separately from OTP delivery limits.
- Require fresh authentication for sensitive account changes. Verify that
  an existing session alone cannot authorize a sensitive change.
- Make security notifications mandatory. Test delivery with optional alerts
  muted and the inbox disabled.
- Show owners the last 90 days of security activity and enable authentication
  audit logs. Test the history cutoff and exclude secrets from both records.
  Audit retention remains a separate decision.

## Account types and profile visibility · revision 18 · 16 December 2026

Provisionally adopt these M02 policies so artists can participate as fans
on the same account while keeping their personal activity private.

- Default to Fan. Allow Artist registration during onboarding, later upgrades
  and conversion back to fan-only access. Allow one artist profile per account.
  Verify that concurrent upgrades cannot create a second artist profile.
- Artists retain fan features without switching accounts. Test that saved songs
  and follows survive an upgrade and remain private. Public visitors can view
  artist profiles but cannot access fan profiles.
- Require a unique username per account. Allow duplicate display names. After
  a username change, reject another before 30 days have elapsed and allow an
  available username at the 30-day boundary.
- Require artist verification for chart eligibility. Verify that selecting
  Artist during onboarding or upgrading later cannot bypass verification.

## Profile fields and privacy · revision 19 · 16 December 2026

Provisionally adopt the [M02 field matrix](modules.md#m02--profiles-privacy-and-account-lifecycle)
to separate public artist identity from private fan activity and student evidence.

- Accept a fan without a campus and an artist without external links. Require
  campus, primary genre and country for artists. Require legal name, date of birth,
  matriculation number and graduation year when applying for artist verification.
- Verify that public profiles show stage names and omit legal names, contact
  details, birth dates, matriculation numbers, fan preferences and activity.
  Check that hiding department, biography or external links also removes them
  from public search results and cached views.
- Deny access to submitted documents to anyone outside authorized verification
  staff, including staff with unrelated review permissions.

## Public artist identity and Nigeria MVP · revision 20 · 16 December 2026

This revision supersedes the display-name and country decisions in revisions
18 and 19. The [M02 validation table](modules.md) records the remaining
provisional customization limits. Earlier revisions remain as decision history.

- Use one unique username per account. For artists this is the actual artist
  name shown throughout CampusCharts. Remove separate display names and their
  length rule. Keep legal names private. Verify that registering Kayo blocks
  another account from registering kayo while preserving Kayo for display.
- Use permanent account and artist UUIDs. Verify that renaming changes the
  public name and profile URL without losing followers, songs, history, badges
  or analytics. Block other accounts from claiming the old name for 30 days.
- Test reserved names, length and character limits, media sizes, crop ratios,
  supported image formats, automatic optimization and genre and link limits.
- Limit the MVP to Nigeria. Default country to NG without requiring user input.
  Verify that only Nigerian campuses are selectable and nationwide charts cover
  Nigeria. This defines platform scope without adding a nationality check.

## Username flexibility and artist URLs · revision 21 · 16 December 2026

Provisionally replace revision 20's username length, character and URL rules
so artists can use their chosen spelling without maintaining a second name.

- Accept 2–40 characters, including accented letters, numbers, underscores,
  periods, spaces, apostrophes and hyphens. Reject emojis and consecutive spaces.
  Test lengths 1, 2, 40 and 41. Preserve capitalization and punctuation for display.
- Generate a unique profile slug automatically. Check that Kayo maps to
  `/@kayo`, Tobi Grey to `/@tobi-grey`, D'Prince to `/@d-prince` and
  J. Blaze to `/@j-blaze` when those slugs are available.
- Names such as Tobi Grey and Tobi-Grey can produce the same base slug.
  Never overwrite or misroute an existing profile. The specific collision
  policy remains open. Account and artist UUIDs remain permanent.

## Artist name as unique username · revision 22 · 16 December 2026

Artist forms have two name fields. **Artist name** is the unique public
username. **Full name** is the private legal name required for verification.
There is no third username or display-name field. This supersedes revision
21's generated slugs and collision handling.
Keep the existing character rules and case-insensitive uniqueness.

- Given a private legal name of Tobi Grey and chosen username `tobsg`, show
  `tobsg` on the artist profile, charts and credits. Resolve `/@tobsg` directly.
  Never derive a public identifier from the legal name.
- Reject a second claim for `tobsg` or `TobsG`. Ask for another username.
  Never assign a numbered variant automatically.
- Preserve distinct usernames in URLs using reversible encoding. Spaces and
  punctuation must not collapse to the same hyphenated string.

## Name comparison and full name visibility · revision 23 · 16 December 2026

Artists control whether their full name appears on their profile. This replaces
the unconditional privacy rule for artist full names in revisions 19, 20 and 22.

- Compare both names without regard to case and preserve entered capitalization
  for display. If one artist claims `tobsg`, reject another claim for `TobsG`.
  Accept multiple accounts with full names `Tobi Grey`, `TOBI GREY` or identical
  spellings. A full name is never a unique account identifier.
- Default **Show full name on my profile** to off. Verify that the public
  profile response omits the full name until the artist enables it. Disabling
  it again removes the name from the response and cached profile views.
- The setting does not change the artist name, profile URL, chart or credit
  labels, verification requirements, or the privacy of fan profiles.

## Profile lifecycle, controls and storage · revision 24 · 16 December 2026

Provisionally adopt the [remaining M02 policies](modules.md#m02-policies-adopted-provisionally-in-revision-24).
These preserve artist history through role and name changes, give artists control
over public information and keep profile completion separate from competition.
The defaults may be revised through later decisions.

### Acceptance checks

1. Convert an artist to fan-only access. Verify profile hiding, song archival,
   inactive followers, retained name, history, awards, analytics and library.
   Block reactivation before day 30. Never extend student verification on conversion.
2. Rename an artist. Check the 30-day cooldown, name reservation and redirect,
   follower notification and internal history. Past entries show the new name
   with unchanged ranks. Reusing a released name cannot redirect to its former owner.
3. Reject self-assigned verification indicators. Revoking a status removes
   its indicator without removing earned medals.
4. Test all 13 privacy defaults on a fresh artist profile and verify that
   visibility updates invalidate cached public views.
5. Confirm that all nine completion criteria total 100%. Omitting both link
   categories yields 90% with identical ranking inputs and eligibility.
6. Exercise name, impersonation and image reports, abusive edit controls,
   suspension and reinstatement. Check protected names and staff history.
7. Reject stale PATCH requests. Confirm privacy and history survive cache loss.
   Verify optimized image delivery and cleanup without deleting active images.

## Student verification deferred and future audio arts · revision 25 · 17 December 2026

Many students lack institutional email. To keep onboarding accessible, defer
M04 beyond the MVP. This supersedes earlier student verification gates and the
student component of profile completeness. Keep M01 account email verification,
optional phone verification and independent recording ownership checks.

- Test a new artist with a personal email and a self-selected Nigerian campus.
  No institutional email, enrolment evidence or verification-only fields are
  required. Show no student badge, verification prompts or completion penalty.
- With M04 absent, allow eligible submissions, publication, chart participation
  and medals under their ordinary rules. Campus affiliation is self-declared.
  No missing proof should be recorded as a successful verification.
- Keep M05 music-focused for the MVP. Consider poetry and other audio arts in
  future releases. This direction does not approve the remaining M05 proposals,
  direct audio hosting or a particular competition format.

## Campus membership and music catalogue · revision 26 · 17 December 2026

Provisionally adopt [M03 and M05 policies](campus-catalogue.md) to support
Nigerian tertiary institutions and music discovery without institutional
credentials. Revision 25 continues to defer M04. Future audio arts, including
poetry, should reuse common workflows without entering music charts.

1. A fan can omit campus. An artist selects one active campus and cannot
   transfer again within 90 days. Earlier campus results remain unchanged.
2. Submit a manual song without provider accounts or student evidence. Require
   independent review and preserve the approved version during edits.
3. Confirm two primary artists on different campuses produce one nationwide
   song entry and at most one entry on each represented campus.
4. Test version grouping, duplicate review, scheduled publication, archiving
   and restoration without losing IDs, history or awarding publication points.

## Integrations and engagement · revision 27 · 17 December 2026

Provisionally adopt [M06 and M07 policies](integrations-engagement.md) to
keep external services optional and make fan activity consistent across devices.
Distribution remains a future proposal. MVP uploads and outbound publishing
of full recordings stay disabled.

1. Disable provider analytics and confirm that approved listening links still
   work. Disconnect a grant and check that synchronization stops while the
   canonical song, chart history and eligible first-party engagement survive.
2. Verify that links, imports and account authorization cannot publish music
   externally. Provider statistics must never change chart results.
3. Toggle a like repeatedly, then open two providers for the same song on
   one day. Verify independent library state and one daily outbound candidate.
4. Exclude guest and self activity from competition. Confirm private history
   controls and recap deduplication across devices. M08 owns scoring decisions.

## Ranking, publication and institution scope · revision 28 · 17 December 2026

Provisionally adopt [M08 and M09](ranking-publication.md) for staging. The
institution is the only local competitive unit. This supersedes separate campus
membership, ranking and awards in previous revisions. All FUTA locations share
one institution ID. Apply the same grouping to discovery, follows and analytics.

- Verify that two FUTA co-primary artists create only one FUTA song entry and
  that an institution can include an eligible artist outside the national Top 100.
- Reproduce the documented scores of 615, 605 and 592. Test caps, co-primary
  allocation and zero featured credit before revisiting weights in simulations.
- Verify cutoff boundaries, idempotent publication, delayed data, historical
  affiliation and award reconciliation after a correction.
- Keep MVP scoring first-party only. Explore permitted external listening
  signals in a later release to better reflect music consumption and encourage
  linking. No future formula or provider use is authorized by this decision.

## M10 achievements · revision 29 · 17 December 2026

Provisionally adopt all [M10 policies and rollout phases](badges-proposal.md)
and the [70-definition catalogue](badge-catalogue-proposal.csv). Recognize
repeat success while preserving separate song, artist, fan and institution
histories. Future categories remain outside the initial catalogue.

- Verify 41 repeatable definitions and 29 single milestones per applicable
  collection. A #1 debut can also unlock independent milestones, never movement.
- Replay 16 consecutive appearances for two Chart Regular grants. Correct an
  invalid third win and reconcile Triple Champion, medals and notifications.
- Preserve privacy on collections, shares and authenticity pages. No award
  contributes competitive points. The existing 25 database definitions remain
  the starting implementation.

## Discovery and notifications · revision 30 · 17 December 2026

Provisionally adopt the full [M11 and M12 policies](discovery-notifications-review.md).
Help artists gain exposure without changing charts. Group relevant updates
while preserving privacy and independent mandatory security delivery.

1. Verify search ordering, institution scope, 30-day new releases, 14-day recent
   additions, 90-day emerging eligibility and the 20 nationwide or 10 local
   distinct-user trend thresholds. Disabling personalization cannot change ranks.
2. Remove archived and restricted content immediately despite cached results.
   Hiding an institution on a profile does not hide public competition affiliation.
3. Test independent role inboxes and shared account alerts, multi-artist deduplication,
   corrected awards, quiet hours, 90-day inbox retention and disabled inbox security.
   Verify notifications cannot expose private actions or change ranking.
4. Check every delivery channel against preferences and account lifecycle.
   Use only staging mail sinks or allowlisted recipients during testing.

## Analytics, moderation and administration · revision 31 · 17 December 2026

Provisionally adopt all [M13, M14 and M15 policies](analytics-moderation-admin-review.md)
to protect fan privacy, preserve fair review and limit privileged changes.
This completes initial policy review for 14 modules. Student verification
(M04) remains deferred. Future capabilities retain their rollout limits.
Implementation, staging tests and applicable pre-launch reviews remain separate.

1. M13 — Verify owner and co-primary permissions, 9 versus 10 distinct people,
   missing data versus zero, comparable periods, CSV privacy and expiry, and
   uninterrupted first-party reports during provider outages.
2. M14 — Verify duplicate reports cannot trigger sanctions by volume. Protect
   reporters, route rights cases appropriately, enforce deadlines, require an
   independent appeal reviewer and reconcile successful appeals across modules.
3. M15 — Test 2FA, staff session expiry, revoked access, two-person approval,
   rejected stale approvals, mandatory audit writes and staging isolation.
   Exercise emergency access and restore backups against recovery targets.

## Identity implementation defaults · 18 December 2026

The [M01 implementation](modules/identity.md) applies revisions 12–17.
The following are provisional engineering choices pending deployment review.

- Treat one issued session as one device. Label by coarse browser platform.
  Count successful access-token validation and refresh as activity. Test
  revocation, parallel refresh and the fixed 90-day ceiling.
- Trust signed, verified Gmail or Workspace identities for new accounts.
  Require email OTP first for other addresses. Test explicit linking and
  reject any attempt to infer account ownership from an email match alone.
- Require a session-bound email challenge and any configured factor for a
  five-minute fresh-authentication window. Test that sign-in alone cannot
  replace a contact, link Google or change two-factor settings.
- Send mandatory alerts through a dedicated encrypted queue. Three failed
  account proofs in 15 minutes trigger an alert independently of throttling.
  Check retry deduplication and the 90-day owner history boundary.
- A manual review request records an encrypted contact for support. Evidence
  and approval policy are unresolved. Submission cannot restore access.

## Profiles and membership implementation · 18 December 2026

[Phase 5 defaults](decisions/005-profiles-membership.md) implement revisions
20–26 and 28. The following choices are provisional pending product review.

- Count the 90-day transfer interval from initial enrollment and each move.
  Verify the old institution immediately before the boundary and the new one
  at the boundary. Retiring the former institution cannot rewrite a result.
- Normalize completion over 80 available points without M04. Both missing link
  groups give 87.5% when all other available criteria are complete. The earlier
  90% test used the deferred verification weight. Never change ranking inputs.
- Require fresh proof for conversion, reactivation, deletion and restoration.
  Restore only before the 30-day deadline. Check public hiding on request,
  cancellation before cleanup and eventual media cleanup after an outage.
- Reserve all former usernames for 30 days. Only former public artist names
  redirect. Test private fan renames before artist onboarding.

## Music implementation defaults · 18 December 2026

[Phase 6](decisions/006-music.md) implements the single-song review workflow in
revisions 2 and 26. The following conservative defaults need product review.

- Keep one current public snapshot. Submit a replacement and verify the earlier
  version remains visible until a new independent approval takes effect.
  Require fresh credit consent per snapshot to avoid transferring consent.
- Count resubmissions toward daily limits to bound review load. Confirm stale
  decisions fail and scheduled publication retries produce one event.
- Hide a converted artist's catalogue until explicit restoration. Verify that
  reactivation alone leaves songs archived and that the song UUID survives.
- Show draft warnings in the owner library. Grant at least 14 days from the
  actual warning so a delayed worker cannot erase a draft without notice.

See [remaining M05 policy work](modules/music.md) for features still planned.

## Provider implementation defaults · 18 December 2026

[Phase 7](decisions/007-integrations.md) implements the manual link path from
revision 27 and a conditional YouTube adapter. Deployment remains opt-in.

1. Keep claims separate from grants so approved listening survives disconnect.
   Confirm that hiding or archiving the song removes its public links and
   that review alone cannot publish a draft.
2. Reserve a recording at independent approval to avoid unreviewed URL
   squatting. Test duplicate approvals across songs and callback replay.
3. Require separate consent per video. Check missing counts against measured
   zero, preserve the last successful observation during an outage and remove
   observations on disconnect. No provider value enters ranking.
4. Retire grants after 28 days without reauthorization. Check the worker's
   cleanup and failed revocation queue before enabling external access.

## Fan engagement implementation defaults · 18 December 2026

[Phase 8](decisions/008-engagement.md) implements M07 under revisions 7, 27
and 28. The following defaults separate private collections and later scoring.

1. Retry a library write from another session. Verify one transition, one annual
   positive per Lagos year and at most one original eligible acquisition.
   Undo must preserve the event sequence for future cutoff evaluation.
2. Keep a contributor's own save private and exclude it from acquisition.
   Reject self-likes. Check two providers yield two permitted history entries
   and one daily song-open key without affecting the canonical song.
3. Block an artist and verify both follows disappear while private likes remain.
   Remove the block without restoring the follows. Check inactive follows return
   after artist reactivation and archived songs remain removable.
4. Pause or clear personal history without resetting daily keys or library state.
   Check owner-only PNG exports omit names, contact information and raw activity.
   Review daily-key retention and abuse controls before production.

## 18 December 2026 · Phase 9 simulation defaults

Revision 28 remains provisional. [M08](modules/ranking.md) freezes the earliest
membership overlapping the period through cutoff so a new artist can participate
and later transfers cannot move an existing entry. The latest integrity review
visible at capture may affect a new simulation of an earlier period. It cannot
rewrite an existing run. Reject cutoffs before reliable history begins or after
the current time. Optional cleanup expires private simulations after 90 days.

Validate the worked totals, post-cutoff replay, independent review, restricted
owner response and single completion event. Require a separate approval before
official use. Review retention, snapshot size and worker throughput before launch.

## 18 December 2026 · Phase 10 staging implementation

[Chart publication](modules/charts.md) is opt-in. To keep simulations private,
an independent reviewer may activate the simulated version prospectively.
Compute each official series separately after its allowance. Require another
staff member to confirm the preparer’s exact result. Unresolved integrity
reviews conservatively hold the calculation. A gap in recorded periods
prevents a movement comparison. A correction retains the original edition URL.

Verify that concurrent approval creates one publication, a failed event rolls
back all placements and a correction emits a reconciliation request. Confirm
that archived peaks stop at the selected date and that pausing publication
leaves public reads available. M10 consumption, M14 appeals and notifications
remain separate deliverables. This change grants no production approval.

## 19 December 2026 · Phase 11 staging implementation

[Revision 29](badges-proposal.md) remains provisional. M10 uses stable
occurrence keys so approved corrections can change evidence and restore
milestones without issuing duplicate grants. New rule eligibility starts at
migration 013. Legacy awards keep their IDs. Fan favourites now carry separate
automation eligibility because their validity cannot be inferred from ranking.

Verify 70 definitions and 41 repeatable rules, 16 appearances, correction
and restoration of Triple Champion, privacy controls, repeated saves,
pin removal and account erasure. Keep automated delivery and sharing off
until privacy, replay costs and retention have been reviewed.

## 19 December 2026 · Phase 12 discovery implementation

[M11](modules/discovery.md) projects current approved data directly to prevent
stale search hits after archival. Resolve historical chart scope from M09.
Use the existing M07 account preferences and one shared five-query history.
Migration 015 trims duplicate and excess terms. Both write paths now enforce
the revision 30 limit of 100 characters. Search suggestions write nothing.

For staging, calculate rolling trends on read using selected public entity IDs.
Keep the existing song recommendation contract and expose personalized artist
suggestions separately. Verify the 10/20 distinct-account thresholds, release
windows, private history pause and clear, independent editorial approval and
positive movement across adjacent official weeks. Performance targets remain
subject to measured load testing.

## 19 December 2026 · Phase 13 staging implementation

[M12](modules/notifications.md) retains one account security record and
uses independent optional delivery. Existing encrypted M01 warnings stay
mandatory. Versioned controls prevent a temporary mute from becoming a
backlog. Use a role-specific decimal message cutoff across sessions and
resolve typed destinations at opening. Count snapshots reconnect every
15 seconds to avoid holding account locks or pooled connections.

Verify late follows, one notice for a collaborative release, account and
artist isolation, post-cutoff messages, stale links, correction replay,
quiet hours, stable gateway retry keys and 90-day retention. Production
mail reconciliation, operational load targets and future module sources
remain separate work. No delivery or inbox interaction affects scoring.

## Phase 14 implementation · 19 December 2026

[Private analytics](modules/analytics.md) implements the first-party reporting
portion of revisions 8 and 31. Read committed activity at request time to
incorporate corrections and erasure. Use complete Lagos days, up to five
recent releases and private, expiring export selections. Refresh permissions
and suppression at download. No change to score inputs or provider consent.

Verify missing coverage versus zero, 9/10 suppression, separate destinations
and unique openers, access loss, export expiry and first-party independence
from provider availability. Scheduled summaries, exposure collection and
operational targets remain outside the staging implementation.

## Phase 15 implementation · 19 December 2026

[Moderation staging scope](modules/moderation.md) implements revision 31 with
separate receipts, confidential case handling and independent appeal review.
Reference-only intake avoids exposing unscanned attachments. Separate critical
intake budgets protect the urgent path. Temporary terms require explicit review
and release. Domain corrections retain their original approval requirements.

Verify duplicate reports leave visibility unchanged, authorized decisions
survive pauses, concurrent reviewers cannot issue two outcomes, private replies
remain isolated and an overturn releases only the relevant restriction.
Confirm operational escalation, secure evidence handling and exceptional appeal
procedures before rollout.

## Phase 16 implementation · 19 December 2026

[Staff governance](modules/staff.md) applies revision 31 at the API composition
boundary. Provision a named owner and access administrator in a single
deployment transaction so a second participant exists before protected work.
Require a separate session bound to M01, live scoped grants, authenticator
step-up, redacted reasons and transactional audit. Public charts remain
independent. Staff tools cannot directly edit rankings or deployment switches.

Verify backup codes cannot elevate a browser, independent approval is bound
to unchanged versions, grant revocation invalidates sessions and audit outages
roll back protected writes. Hardware emergency access, supervised staff
recovery, protected external audit copies and recovery exercises remain
pre-launch work.

### 19 December 2026 · Phase 17 deployment compatibility

A reachable database may belong to a different release. Require database-backed
readiness and worker batches to verify the embedded migration history. Keep
liveness independent so an outage does not trigger needless restarts.
Accept when replay succeeds, divergent history prevents readiness, a restricted
reader can serve public charts and badges, private data stays inaccessible
and registered routes match OpenAPI. See [acceptance evidence](testing/phase-17.md).
This phase leaves M04 deferred and changes no ranking or publication policy.

### 19 December 2026 · Phase 18 frontend foundation

Introduce a separate [public chart reader](architecture/web.md) to begin
the frontend while preserving the directly openable prototype. Verify
labelled samples, mobile and keyboard access, permanent edition links,
corrections and unavailable subjects. Configured API failures must never
display sample placements. See [acceptance checks](testing/phase-18.md).
No change to ranking, publication, enabled modules or the API contract.

### 19 December 2026 · Phase 18 artist and song pages

Link identified chart entries to permanent artist and song pages so readers
can explore a placement and return to its edition. Use prototype history
snapshots for both sample rankings and detail graphs to avoid conflicting
figures. Preview actions stay local. Verify hidden identities remain
unlinked, sample-only IDs never reach the API, and missing optional
catalogue data cannot replace public fields with fixtures.
See [web checks](testing/phase-18.md).

### 19 December 2026 · Phase 18 Explore and Following

Use shared navigation to discover music and revisit followed artists.
Preserve Explore filters when returning from a profile. Keep sample
follows in the same browser library as profile controls. Show nationwide
weekly ranks and linked songs in sample Following. For configured APIs,
use the existing M11 release feed for followed artists, campuses and
genres. It supplies songs only. Never infer account relationships from
sample preferences or send credentials to public discovery endpoints.

Verify search combinations, missing results, mobile navigation, profile
round trips, follow removal, signed-out behavior and private cache headers.
See [web checks](testing/phase-18.md). No changes to scoring or API policy.

### 19 December 2026 · Phase 18 campus browsing

Give readers a searchable Campuses directory and a stable detail page
for each school. The shared menu opens the directory. Explore campus
results open the selected campus and preserve the search on return.
Use campus positions for top artists and songs and nationwide movement
for rising artists. Keep affiliations self-declared. Do not infer
enrollment or recalculate official positions from visible rows.

Verify the sample switcher, local comparison on detail links, weekly,
monthly and yearly champion links, restricted entries, and independent
directory and highlights availability. The sample spotlight and archive
are illustrative. See [web checks](testing/phase-18.md).

### 19 December 2026 · Phase 18 chart history

Use one chart reader for sample chart filters, campus charts and past
champions. Applying a campus change retains the selected edition.
Changing cadence selects its newest edition. Dismissing a draft leaves
the chart untouched. Preserve chart context through artist and song URLs
so that a historical song opens the recording placed in that edition.

Sample movement compares the same subject in adjacent editions only.
Compute peak, appearances and wins through the selected date. Preserve
national sample points when displaying a campus position. The M09
contract remains authoritative for public history. Never reconstruct a
published placement from current catalogue data. Verify archive boundaries,
gaps, disabled history, campus links and detail round trips in the
[Phase 18 checks](testing/phase-18.md).

### 19 December 2026 · Phase 18 medal collections and sample sharing

Give artists and songs a three-medal preview, a complete collection and
individual detail dialogs. Preserve return context and link chart evidence
where supplied. Use the prototype artist medals. For sample songs only,
illustrate weekly podium finishes from the same campus chart history,
matching both artist and recording. These illustrations never create awards.

Allow explicitly requested PNG downloads and native sharing of labelled
sample cards. The Phase 11 privacy and rollout decision still applies
to real awards. Public visibility does not grant owner sharing rights.
Check identity matching, revocation, unavailable collections, evidence,
three distinct 1080 × 1350 exports, cancellation and download fallback.
See [Phase 18 checks](testing/phase-18.md).

## 20 December 2026 · Phase 18 account access

Keep charts open to guests. Offer passwordless sign-in and sign-up in
shared navigation so visitors can choose when to personalize their account.
Use the same M01 login flow for both entry points. Go controls registration
and session issuance. Show setup for an uninitialized profile only.

Fans choose a name and campus and may follow suggested artists. Artists
choose a stage name, campus and genre and may add a biography. Creating
a profile grants no verification or chart placement. Keep optional phone
verification after sign-in in configured mode to satisfy M01 reauthentication.

Check wrong codes, abandoned setup, both roles, sign-out and return,
second factors and explicit device replacement. See [Phase 18 checks](testing/phase-18.md).

## 20 December 2026 · Phase 18 dashboards and settings

Give returning owners a private home through Account. Separate fan
collections, recap and milestone progress from artist music, reports
and medal links so users see relevant actions without changing roles
on the server. Use the prototype role switch only in browser previews.
Keep sample account details out of public artist fixtures and real data
out of preview storage. Sample achievement counts illustrate current
selections and never issue awards or affect rankings.

Apply versioned edits to an existing profile. Allow campus selection
for fans. Configured artists must use the separate transfer process.
Retain other profile fields and require explicit confirmation before
revoking another session. Keep optional modules independent so a disabled
report or unavailable preference does not block core editing. Check
role separation, stale versions, cancelled changes, private visibility
and sign-out using the [Phase 18 scenarios](testing/phase-18.md).

## 20 December 2026 · Phase 18 artist studio

Provide a private route from the artist dashboard to each owned song.
Keep draft creation, review, platform claims and chart placement separate
so a metadata correction or link approval never publishes an edit.
Preserve the last approved copy through revisions. Keep sample publication
within the local artist profile preview. The three sample chart identities
and first-party scoring rules stay unchanged.

For the browser preview retain manual entry, sample connected tracks,
pasted links and simulated review. Restoring an archive reopens a private
draft. For configured owners follow [M05](modules/music.md) and
[M06](modules/integrations.md). Save the song before starting a link
claim because the API scopes previews to owned song IDs. Restore the
approved version only after confirmation and server eligibility checks.
Only staff can approve or schedule real releases.

Check role access, reload after creation, correction without a new song
ID, ownership pending, withdrawal, stale writes, approved-copy isolation,
archive and both restore paths in the [Phase 18 tests](testing/phase-18.md).

## 20 December 2026 · Phase 18 analytics screens

Replace the dashboard's fixed 28-day summary with dedicated private
artist and song reports. Link from Account, Artist studio and each
managed release. Carry the period between scopes. Compare matching daily
or weekly positions in the plot and exact table. Keep unavailable values
distinct from measured zero so release dates and coverage gaps are visible.

Retain the 14 December sample cut-off, three chart recordings, per-metric
campus splits and local aggregate CSV. For configured accounts use
[M13](modules/analytics.md) as the authority. Exclude profile views from
song views. Artist likes include profile and song activity. Label supporter
institutions separately from follower mix. Never infer a missing partition
or series value. Provider counters and chart scoring remain independent.

Check all three prototype totals and splits, fan redirects, unavailable
new songs, window continuity, keyboard-accessible tables, export scope
and access loss. See [Phase 18 tests](testing/phase-18.md).

## 20 December 2026 · Phase 18 notification inbox and preferences

Link the private inbox from shared navigation and settings. Limit the
bell to the signed-in role so shared security messages never inflate
artist or fan counts. Keep account alerts in a separate configured view.
Use the prototype's All and Unread filters, local timestamps, individual
read controls and role-specific preview topics. Apply mutes to future
alerts and leave history intact. Keep existing browser preference keys.

Use [M12](modules/notifications.md) for configured topics, read cutoffs
and opening decisions. Unavailable or unsupported destinations leave the
visitor in the inbox. A stale preference write reloads current choices
and requires a new selection. These controls affect in-app topics only.
Security warnings remain mandatory. No score inputs change.

Check persistence, profile isolation, muted previews, release links,
post-cutoff delivery, unavailable destinations and concurrent edits in
the [Phase 18 scenarios](testing/phase-18.md).

## 20 December 2026 · Phase 18 artist verification

Keep the prototype campus check available to sample artists so they can
preview status changes without submitting evidence. Scope approval to the
selected campus and respect the artist student-alert preference. Check
that a reset survives reload and that fan accounts cannot run the preview.

Revision 25 still defers M04. Configured artists can inspect their M02
identity badge only. A missing profile or flag means unknown. Check that
retry can resolve both badge values. Neither path changes release access,
chart eligibility or scores.

## 20 December 2026 · Phase 18 connected music platforms

Keep public artist URLs, private provider grants and song claims separate
so disconnecting an account preserves published destinations. Expose the
artist page from My music and settings. Sample artists can simulate YouTube
and SoundCloud consent, denial, expiry, reconnection and disconnect. Limit
sample track suggestions to connected providers. No chart points or
publication rights follow from linking.

Configured access follows [M06](modules/integrations.md). Support up to
three YouTube channels, explicit channel selection, primary choice and
confirmed disconnect. Other services remain link-only. Verify that editing
one public URL preserves the others, a stale version cannot overwrite them,
and no provider secret or token enters browser storage.

## 20 December 2026 · Phase 18 platform versions and ownership review

Use one CampusCharts song for multiple provider versions. Keep the
prototype match picker and simulated approval in sample mode only.
Show sample counts per connected recording, distinguish hidden and missing
counts and suppress them after expiry or disconnect. A pasted URL never
supplies sample counts. Check duplicate recording links across the sample
library and keep other versions when unlinking.

Configured claims require a saved song because the existing M06 preview
binds the recording to its song ID. Even a channel suggestion requires an
explicit attribution declaration. Show feedback, collect private evidence
only on request and send the current claim version for resubmission,
preference and removal. Only confirmed links can be preferred. Verify
stale writes require refresh and artist controls cannot approve real claims.
These actions grant no publication rights or chart points.

## 20 December 2026 · Phase 18 reporting, rights and appeals

Keep the prototype attribution correction flow on songs and in the studio.
Use a separate rights declaration so a routine correction never requires
contact or ownership details. Offer reports and disputes on artist pages
and individual studio links. When a public recording is selected, send its
claim ID. Use the song ID for credits and artwork. A report never changes
the catalogue, chart scores or ownership directly.

Use existing [M14 permissions](modules/moderation.md) for confidential
receipts, replies, decisions and appeals. Keep guest safety and rights
intake separate and reference the public location. Accept private text
references only. Never put evidence in links. Simulate pending receipts
locally without saving explanations, contact details or rights evidence.

Check that signed-in users can follow their receipt, reply to an open
request and appeal an eligible decision. Check stale requests and repeated
submissions, status isolation, unavailable intake and release appeals
using the reviewed submission ID.

## 20 December 2026 · Phase 18 staff moderation

Use the existing account and studio visual conventions for a private
staff workspace. The HTML prototype has no dedicated staff view. Link
Overview, Cases and Appeals from staff navigation and open the workspace
from account settings. Scope dashboard figures to the returned queue
of up to 100 cases. The queue marks new appeals through the appealed state.
Continue assigned appeals in Cases because the list omits appeal history.
Never read confidential details in bulk to infer that history.

Use [M14](modules/moderation.md) for case handling and [M15](modules/staff.md)
for staff sessions, scoping and audit. Check that an explicit detail read
shows authorized evidence, a conflict clears the stale case, and submitting
a protected proposal never counts as independent approval. Check that
reviewers cannot issue ordinary findings during appeal review. Sample
review uses fictional fixtures only and has no effect on personal reports,
catalogue visibility, access or rankings.

## 20 December 2026 · Phase 18 staff administration

Extend the shared staff navigation and dashboard styling. Keep aggregate
statistics, access management and redacted audit reads independent so that
one permission never implies another. Display the fixed M15 role catalogue
and describe each permission. Support resource scope only where permitted.
Keep owner grants global and permanent. Use the principal version from the
selected grant, or zero for a first invitation.

Follow [M15](modules/staff.md) for independent approval, invitation expiry,
authenticator verification, revocation and final-owner protection. Verify
that stale changes require a refresh, acceptance uses the invited account
and denied audit requests clear earlier records. Keep real grants, audit
events and verification codes out of browser storage. The preview is
fictional and cannot authorize staff actions.

### 20 December 2026 — Staff operations in Phase 18

Give operators a single view of worker and delivery health with separate
queues for security review and incident response. Follow [M15](modules/staff.md)
for authorization and independent review. Only offer recovery for displayed
expired leases and submit the observed attempt to avoid retrying newer work.
Keep alerts redacted. Show incident severity, owner and history, and allow
only the next state from the observed version. Verify that closure is final,
stale updates require a refresh and denied reads clear protected rows.

### 20 December 2026 — Staff chart management in Phase 18

Expose [M09](modules/charts.md) through staff navigation so publishers can
review the exact proposed order before it becomes public. Keep activation
prospective, enforce Lagos calendar boundaries in the form and leave final
eligibility, scoring, holds and approval independence to Go. Separate the
public correction notice from the private audit reference. Verify that
approval sends the reviewed checksum, failures clear private placements and
a repeated receipt links to the same permanent edition.

### 21 December 2026 — Private ranking review in Phase 18

Expose [M08](modules/ranking.md) to integrity staff so they can inspect
first-party inputs before chart publication. Keep simulation positions
private and preserve the server order, exclusions and informational status.
Verify that retries of an unconfirmed window reuse the request ID, decisions
reference the latest reviewed record and stale or denied actions clear the
history. Recompute with a fresh request after review. Publication policy
and scoring remain unchanged.

### 21 December 2026 — Award review in Phase 18

Give staff a way to review individual occurrences without changing the
underlying chart order. Follow [M15 approval](modules/staff.md) and
[M10 replay](modules/badges.md). Verify that a pending revocation leaves
the award visible, a second reviewer must repeat the exact command and
reconsideration only releases a nonlegacy manual hold. For a placement
error preserve the current series and revision, then prepare a correction
through [M09](modules/charts.md). Keep audit references separate from the
public correction notice.

### 21 December 2026 — Staff release review in Phase 18

Give independent reviewers a private view of the submitted revision so
they can inspect credits, duplicate hints and artwork before publication.
Follow [M05](modules/music.md) for release eligibility and scheduling.
Verify that inspection fetches the cover on demand, approval requires a
loaded cover, negative decisions carry an artist-facing reason and a stale
write clears the review. Keep the historical release date independent of
the Lagos publication schedule.

### 21 December 2026 — Staff platform ownership in Phase 18

Help independent reviewers distinguish competing song assignments from
multiple players for the same recording. Compare loaded claims by provider
and recording across different song IDs. Keep private evidence separate
from owner feedback. Verify that switching claims clears draft feedback,
decisions use the selected version and conflicts require a fresh lookup.
[M06](modules/integrations.md) retains final assignment authority, including
records outside the queue. Confirmation adds no ranking points.

### 21 December 2026 — Editorial discovery in Phase 18

Let editors check a proposed artist, song or campus against its Explore
appearance before a second editor approves it. Follow the visibility and
timing rules in [M11](modules/discovery.md). Keep the editorial reason and
audit reference out of the public card. Verify that placements last at most
168 hours, the end is exclusive and an expired or approved pick has no
approval control. Test author conflicts, hidden targets and denied access.
Editorial placement has no effect on chart scores.

### 21 December 2026 — Support account lookup in Phase 18

Give support staff a way to check an account against an existing case
without revealing the full email. Require an explicit lookup by account
UUID with an opaque case reference following [M15](modules/staff.md).
A masked match alone cannot establish ownership. Verify that invalid
references never reach the API, mismatched or unmasked responses are
discarded and changing either field clears any previous result. Keep
contacts and references out of page URLs and browser storage.

### 21 December 2026 — Phase 18 sample chart dates

Render sample chart week labels consistently from UTC date parts because
server and browser date range spacing differed during hydration. Check
month and year boundaries and verify that Charts and sample detail pages
hydrate without errors. The [frontend audit](testing/phase-18-completeness.md)
records proposed follow-up work separately from adopted requirements.

### 21 December 2026 — Recovery and engagement in Phase 18

Close the two High [audit findings](testing/phase-18-completeness.md)
using existing M01 and M07 operations. Offer recovery before sign-in,
keep challenge responses neutral and require both phone and new email
proofs for replacement. A manual review reference never starts a session.
Keep private library state out of public page caches. Reflect confirmed
artist follows, likes and favourites and song likes and saves across
reloads. Leave authorization and scoring with Go. See the
[acceptance checks](testing/phase-18.md#recovery-and-connected-engagement).

### 21 December 2026 — Phase 18 responsive web controls

The [responsive audit](testing/phase-18-accessibility.md) found nested
chart controls, crowded labels, low contrast and small targets. Keep
profile links and chart disclosures independently keyboard operable.
Provide skip links for repeated navigation and visible focus on controls.
Check 24 CSS pixels in both dimensions for sampled targets, legible
labels and no document overflow at 320, 768 and 1280 pixels. Allow local
scrolling for dense timelines and staff links while preserving keyboard
access. Recheck manual assistive technology coverage before release.

### 21 December 2026 — Phase 18.28 offline chart access

Support intermittent connectivity without storing personalized pages.
Keep at most five opened chart snapshots per browser origin. Expire
them after seven days on the next read or save. Distinguish sample
charts from published revisions, show the save time, allow clearing
and explain that an offline copy may be out of date. Only display
public chart metadata. Never queue interactions, alter scoring or
substitute saved content for an HTTP error. Verify offline launch,
reconnection, eviction and private-route isolation with the
[production browser checks](testing/phase-18.md#offline-charts).

### 22 December 2026 — Phase 18.29 frontend completion

Close the [audit gaps](testing/phase-18-completeness.md) using existing
M01, M02, M06, M07, M10 and M11 contracts. Carry the library position in
tab memory so returning to a detail page does not expose the cursor.
Distinguish saved songs from favourite artists. Keep connected history,
recommendations, award history and recap reads private. Honour the owner's
search-history and recommendation preferences. A recap export requires
an explicit download. Check numeric pin slots, eligibility, revoked
medals, the Lagos year boundary and unavailable optional modules.

Artist creation uses the existing owner version. Make the shared identity
and campus visible before submission. Cropping is optional and local
until Save. Recheck YouTube grants when the consent tab returns focus.
Use the existing revision 16 deletion and restoration rules. A denied
profile read alone never proves pending deletion. Exercise cancellation,
failed proof, accepted deletion and explicit restoration with local
fixtures. See the [completion review](testing/phase-18-completion.md).

### 22 December 2026 — Account navigation and layout

Keep sign-in and sign-up focused on account access. Hide the shared
chart navigation on both pages and mark the current action visually
and with `aria-current`. Keep the chart scope distinct from the chart
tabs and ensure account controls remain legible on narrow screens.
See the [layout acceptance checks](testing/phase-18.md#chart-and-account-layout-checks).

### 29 December 2026 — Institution review and campus transfer

Staff need a way to review missing campus suggestions without identifying
the accounts that submitted them. The institutions queue groups suggestions
by name and state, suppresses directory names and aliases, and leaves
recognition decisions to authorized staff. A request does not change
membership. Account settings use the shared profile version for transfers.
Verify the 90-day boundary, continuous period history, cleared department,
separate fan affiliation and retirement in the [Phase 19.19 checks](testing/phase-19-19.md).

### 29 December 2026 — Media review and publication

Artists need to return to an upload after independent review. The owner
queue keeps approved photos and covers available for explicit selection
before expiry. Approval alone cannot publish them. Fan photos stay private
and bypass review. Reviewers see only pending artist images belonging to
other accounts. Verify publication, replacement, cancellation, retention of
referenced artwork and eventual deletion in the
[Phase 19.20 checks](testing/phase-19-20.md).

### 29 December 2026 — Artist administration

Moderators need to review and reinstate artists even while public profiles
are hidden. Staff can look up decision flags and the current profile version
by artist ID. Suspension requires two moderators. A pending proposal leaves
public visibility unchanged. Verify stale decision rejection, independent
approval, reversible verification and institution flags, reinstatement and
audit outcomes in [Phase 19.21](testing/phase-19-21.md).

### 29 December 2026 — Registered music collaborators

Owners can add registered primary and featured artists alongside text-only
credits. A registered artist must consent to the current revision before
submission. Each revision requires a fresh decision, even when the same
credit remains. The artist can accept or decline in the studio within 14
days. Verify expiry, replay rejection, revision changes and public credit
attribution in [Phase 19.22](testing/phase-19-22.md).

### 30 December 2026 — Per-video provider consent

Connecting a channel lets the owner select that channel when authorizing
a published YouTube video. Each video requires its own grant. Display
provider observations separately from CampusCharts activity and ranking.
Show missing metrics with reasons, preserve measured zero counts, and keep
the public destination when consent is withdrawn. Verify the hourly refresh
limit, cleanup and separate song report in
[Phase 19.23](testing/phase-19-23.md).

### 30 December 2026 — Public links and cards

Shared links must survive artist renames and open the correct web page.
Resolve public handles to stable artist IDs and use the campus web path
for institution targets. Check current visibility before copying a link
or serving a PNG, including from a previously opened page. A hidden
follower total is omitted. See [Phase 19.24](testing/phase-19-24.md) for
rename, privacy, counter and download acceptance checks.

### 30 December 2026 — History and library controls

A fan can remove one occurrence of a search, view or music link opening
without clearing other activity. Use the private history ID because repeated
actions can refer to the same item. Restoring hidden suggestions only resets
dismissals. Removing selected library items requires confirmation and affects
only the chosen relationships. Verify cancellation, account isolation,
repeated entries and rollback in [Phase 19.25](testing/phase-19-25.md).

### 30 December 2026 — Inbox recovery and followed releases

Use one authenticated count snapshot per visible role every 15 seconds to
bound database work and recheck access. Fall back to unread counts after
a stream failure. Refresh the open inbox on count changes and clear private
rows on authorization loss. Keep account alerts separate from fan and artist
inboxes.

In unfiltered Explore, show up to five recent clean releases from followed
artists, primary genres or campuses. Respect recommendation opt-out and
artist exclusions. This private list has no effect on chart scoring.
See [combined acceptance checks](testing/phase-19-26-27.md).

### 30 December 2026 - API write consistency and support references

Require the same write marker on guest safety and rights reports as on
account writes. Keep anonymous intake available without cookies. Reject
unmarked and cross-site writes before parsing or charging the report budget.
Give each API operation a unique ID for generated clients. To help support
locate failures without collecting complaint details, moderation errors show
the server's request ID when its header matches the expected format.
See [Phase 19.28 acceptance checks](testing/phase-19-28.md).

### 30 December 2026 - Public artwork and API coverage

A readable song without an artwork reference has no public JPEG to serve.
Return 404 for that request and keep 503 for database or storage failures.
Publishing requirements still apply. Verify the public song and artwork
separately in [Phase 19.29](testing/phase-19-29.md).

The appeal submission alias POST /v1/me/appeals uses submitMyAppeal to
describe its write behavior. Clients generated from the earlier listAppeals
identifier should regenerate and update that method name. The request,
response and canonical POST /v1/appeals path are unchanged.

### 30 December 2026 - Public staging readiness

Include the production Next.js build in the published-data rehearsal.
Require a connected chart page and a ready API before routing traffic.
A preview response alone cannot establish API connectivity. Keep migration
ownership, public reads and worker heartbeat writes on separate roles.
Verify loss and recovery of ledger access in a disposable cluster under
[Phase 20.1](testing/phase-20-1.md). Hosting and domain selection remain open.

### 31 December 2026 - Render staging

Use Render HTTPS hostnames for the disposable published-data deployment
to allow remote review without a purchased domain. Limit the Next.js proxy
to anonymous reads. Require a valid chart directory for web readiness and
a matching migration ledger for API readiness. Verify isolated reader grants,
absence of forwarded credentials and failure on disconnected upstreams.
See the [staging guide](guides/staging.md) for deployment constraints.

### 31 December 2026 - Phase 20.2 interactive staging

Allow temporary synthetic accounts on the isolated Render staging deployment
so reviewers can exercise onboarding without sending messages to real addresses.
Supersede the anonymous-only proxy decision for this deployment. Require the
configured browser origin and mutation header, forward only named session
cookies, and keep responses uncached. No demo session may claim an existing
identity or receive staff privileges. Disable external identity and provider
connections. Reserve the staging catalogue for fictional releases and chart
fixtures. Do not import demo history into live rankings.

Verify signup isolation, profile writes, fan follows, media, refresh, logout,
worker progress and repeatable seeding on a disposable cluster. See the
[interactive runbook](guides/staging.md) and [acceptance record](testing/phase-20-2.md).

### 31 December 2026 - Phase 20.3 verified registration

Separate verified users from synthetic accounts to avoid carrying demo identities,
sessions, releases or rankings into a real registration trial. Store them in
separate logical databases with independent roles and session seeds. Keep the
existing five-minute OTP flow. Accept Google identity only through the configured
web origin and preserve its state cookie through the proxy. Keep external
registration off until sender and OAuth credentials are available. The
[acceptance record](testing/phase-20-3.md) distinguishes rehearsed flows from
live provider checks.

### 1 January 2027 - Brevo for verified registration

Use Brevo for email verification while staging lacks a dedicated sender domain.
Keep Google Web OAuth on the web origin and require a separately verified
sender. Keep the demo active until provider enrollment is complete. Verify
the worker request, duplicate handling, registration and Google callback
state with the [registration rehearsal](testing/phase-20-3.md). External
delivery and consent still need provider qualification.

### 1 January 2027 - Activate verified staging

With the sender and OAuth settings provisioned, switch the API to the
separate account database and disable the web demo banner. Preserve the
original synthetic database for rollback. Check readiness, worker progress,
the absence of identity.demo and availability of email, signup, recovery
and Google. Provider acceptance requires confirmation of real delivery and
consent separately from capability discovery.

## 2027-01-01 • Phase 20.4 verified media

Verified accounts need profile photos, artist covers and song artwork to
survive Render redeploys. Enable profiles.media and music.artwork together
for the API and cleanup worker when all three private R2 settings are
supplied. Missing settings must preserve registration and hide uploads.
Keep fan photos private and require independent approval and publication
for public artist images. Preserve referenced artwork during orphan cleanup.
See [activation and acceptance checks](testing/phase-20-4.md).

### 1 January 2027 • Phase 20.5 verified onboarding

Replace the single staging placeholder with a starter directory so verified
accounts can choose a real Nigerian institution. Keep existing membership IDs
and history. Email authentication verifies account access only. M04 remains
deferred. Check both roles, campus lookup and persistence, same-campus
suggestions and follow persistence in the [rehearsal](testing/phase-20-5.md).

### 1 January 2027 • Phase 20.6 staff provisioning

Verified staging already has an environment record for heartbeat reporting.
M15 must lock and reuse a matching deployment while rejecting mismatches,
previous principals and repeat bootstrap. Preserve M01 email and authenticator
proofs as prerequisites. Expose only the current account ID and session's
remaining proof lifetime to its owner. Bootstrap remains a deployment-only
operation. Keep moderation grants separate from governance. Check concurrent
attempts, invalidation and role separation using the [runbook](guides/staff-render.md).

### 1 January 2027 • Temporary sole administrator on verified staging

For founder testing before the second administrator is available, allow
one deployment-selected verified account to open a staff session after
ordinary sign-in. Preserve existing factors, separate staff cookies, audit,
conflict checks, independent review and normal production controls.
Invalidate pre-grant sessions. The [handover](guides/staff-render.md)
requires the original owner and a second verified person to complete
authenticator proofs before retiring direct access and enabling invitations.
Check account isolation, writes, logout, repeat deployment and handover.

### 1 January 2027 • Account menu dashboard access

Show Admin Dashboard beside Account settings only with an enabled dashboard
and live global owner or analyst access. Read this hint privately and refresh
on focus. Staff session creation and every protected request retain server
authorization. Check the founder link and ordinary fan exclusion through
the registration rehearsal with --founder.

### 1 January 2027 • Phase 20.7 artist identity and release review

Configured artists may request manual review of their public identity
and linked music profiles. No student documents, campus checks or new
personal evidence are collected. Repeat pending requests keep their place.
A decline allows resubmission. Moderators cannot verify themselves.
A request increments the profile version to invalidate older decisions.
The release desk shows current public identity separately from the frozen
recording. Keep artwork inspection, credits, rights checks, conflict rules,
chart eligibility and scoring unchanged. See [acceptance](testing/phase-20-7.md).

## 2027-01-01 • Phase 20.8 • Private media and publication

Configuration alone cannot confirm bucket access. When verified media is
enabled, check the bucket once at API startup without listing or mutating
objects. Keep sign-in available on failure. Reject oversized storage responses
instead of returning incomplete images. Preserve the existing reviewer and
publication rules. Check private inspection, scheduling, cancellation, all
published sizes, archive and restore in [acceptance](testing/phase-20-8.md).

### 1 January 2027 • Direct image uploads and founder dashboard

Supersede the artist image review step in 20.4. Saving the profile uploads
and attaches validated photos and covers without a moderator. Keep unattached
uploads private, allow owners to reuse completed legacy drafts, and preserve
fan privacy, expiry, artist verification and song release review.
The founder dashboard should open from the account menu without an extra
prompt for a missing staff cookie. Require both server-provided access flags,
retain role checks and never replay a write. Verify direct publication,
founder access, logout and ordinary account rejection with the
[verified registration and media rehearsal](testing/phase-20-8.md).

### 2 January 2027 • Live editions and exclusive account roles

Supersede Phase 18.28. Published charts require a connection. Do not serve
an offline reader or persist snapshots. Show an empty publication state when
the chart directory has no editions. Preserve official period boundaries,
historical editions and independent publication review.

An account has one active role. Staff access takes priority and excludes
personal profiles and studio actions. Preserve previous artist records with
inactive_since and retain private fan details. Active artists use the artist
profile exclusively. Fan-to-artist conversion and artist deactivation change
the active role. Staff entitlements still control each administrative action.
Check separate founder, artist and fan sessions with the registration
rehearsal. Verify rejected founder mismatches, retained data, fresh dashboard
access, denied cross-role requests, independent review and the live chart test.

### 2 January 2027 • Phase 20.9 • First chart readiness

Give authorized dashboard readers the recording, effective activation and
published edition counts alongside the existing visible catalogue totals.
Distinguish no submissions from no publications. Preserve independent
release and ranking decisions. Check an empty database and a separate
artist submitting through the verified web proxy. See [staging qualification](testing/verified-catalogue.md).

### 2 January 2027 • CampusCharts record identity and staff navigation

Adopt the supplied gold record and waveform on ink for the web identity,
including the favicon and installed app icons. Keep chart states live.
Loading, empty, unavailable and missing content should be distinguishable,
with contextual actions and reduced motion. Use provider marks and keep
profile links, recording versions and optional channel access distinct.

Show only Charts in the administrator's main navigation. Group staff routes
in a keyboard-accessible menu and keep role checks on the server. Check the
dashboard, keyboard focus, compact widths, deep links and role transitions.
See [frontend checks](testing/phase-21.md).

### 2027-01-02 — Profile, chart and inbox navigation

Adopted to reduce duplicate choices and keep account activity in context.
The live chart browser selects one type at a time, starting with Artists.
Nationwide selects editions without a campus. Selecting a campus shows only
that campus. Staff reach public charts through the workspace menu and have
no personal tab bar. This changes navigation only and grants no privileges.

Combine account notices with the active profile's timeline and unread count.
Keep permissions, item actions, pagination and mark-all boundaries per channel.
Older pages must never advance either read boundary. Profile images support
direct framing before save. Use a shared progress indicator with a static
reduced-motion alternative. See [interaction checks](testing/phase-21.md).
