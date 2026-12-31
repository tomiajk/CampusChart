# Phase 18 web checks

See the [completion review](phase-18-completion.md) for the complete
regression inventory and checks added after the audit.

See the [responsive design and accessibility audit](phase-18-accessibility.md)
for viewport coverage, keyboard and touch checks, contrast fixes and
remaining manual checks.

## Chart and account layout checks

At 320px and desktop widths, verify that the chart scope is uppercase and
the notification header icons sit in the centre of their controls. On
both sign-in and sign-up, check that only the current action is highlighted
and that the main navigation is absent above and below the form.

Check that the Google symbol and label appear together. On sign-up,
Browse charts should disappear after the contact step. Open the campus
search with the keyboard, filter by initials, move through results with
the arrow keys and select with Enter. Escape should dismiss the list.
Opening, filtering and selecting must leave the portraits and form in place.

In Settings, expand each section with the keyboard. Check that labels
use the available row width, recovery fields stay inside the card and
hover adds no orange border. Keyboard focus must remain visible.

The [frontend completeness audit](phase-18-completeness.md) documents the navigation check, its fixture coverage and proposed acceptance checks.

## Recovery and connected engagement

After a production build in `apps/web`, run `node tests/onboarding.mjs`
for sample sign-out and recovery across phone and desktop widths. Run
`node tests/browser.mjs` for the configured flow with local fixtures.

- Try an unavailable method, then request manual review. Stay signed out.
  Reject an invalid email code and retry. Verify phone recovery forwards
  the factor and requires a distinct challenge for the replacement email.
- Check the guest sign-in link and a denied follow. Toggle artist follow,
  like and favourite and song like and save. Reload, including a second
  collection page, reopen from Account and undo. Verify Following changes
  on a fresh request. Fixtures do not deliver messages or prove session
  issuance, server authorization or scoring.

From apps/web use Node 22 or 24 and npm ci. Run npm test and npm run build.
With Chrome installed run node tests/browser.mjs after building. It serves
the production sample locally on an ephemeral port and checks portrait
loading, tab switching, keyboard expansion and overflow at 320, 390 and
1280 pixels. Run node tests/smoke.cjs separately from the repository root.

For an optional manual check use only a disposable local Go API.
Set CC_API_ORIGIN to its origin before starting Next. Check that empty
current charts show an empty state, disabled charts show a disabled state
and an outage offers retry. With a published edition, compare positions,
Lagos dates and points to M09, follow the permanent URL and refresh after
a correction. Confirm an erased subject is unnamed. The restricted role
may expose only IDs. These live checks require separate fixtures.

Detail checks cover opening a song from the chart, changing period and
campus, navigating to the artist, following locally, opening a second song
and returning to the Songs tab. The loopback API fixture checks artist and song
navigation from an edition and back. Unit tests exercise a hidden artist,
unavailable medals, mismatched IDs and unsafe destinations. Live provider,
account and staging checks are outside this frontend suite.

Explore and Following checks cover combined sample filters, accented
names, release order, restricted cards, disabled endpoints and outages.
Chrome exercises navigation at all three widths, returning from details
with filters intact, clearing recent searches, opening a followed song,
unfollowing and the empty state. The loopback fixture checks public
search, the signed-out page, private no-store headers and isolation of
the M01 access cookie from unrelated cookies. No shared account is used.

Campus checks cover directory search, return links, sample switching,
local comparison on the artist profile, champion period selection and
historical song charts. The loopback API fixture links a directory
record to its official edition through highlights. Unit checks exercise
query encoding, invalid and mismatched IDs, a missing highlights route,
redacted positions and the sample history for all three campuses.

Chart history tests traverse all sample periods, editions, kinds and
campuses. Verify points stay national, appearances and peaks exclude
future results and recording IDs follow the selected snapshot. Chrome
checks cancellation, applying and resetting filters, date selection,
boundary buttons, profile comparison and returning to a chart. The API
fixture covers navigation between official editions and returning from
an older archive page. Unit tests cover disabled and mismatched series.

Medal tests check every sample song podium against its exact edition
and exclude revoked, cross-subject and mismatched public rows. Chrome
opens both collection routes and checks thumbnail dimensions and details.
At 390 pixels it downloads three distinct 1080 × 1350 PNGs and simulates
native cancellation and unsupported sharing. A public timeline fixture
checks chart evidence and the absence of sharing controls. No real share
destination or account is used. Device share sheets remain a manual check.

## Account access

After the production build run `node tests/onboarding.mjs` from apps/web
with Chrome installed. The test starts an ephemeral local server. At
320, 390 and 1280 pixels it exercises the shared links, preview email,
optional phone and simulated Google paths, draft cancellation, invalid
codes, role setup, follows, sign-out and return. Browser fixtures intercept
configured /v1 calls for factor and device prompts, version-zero fan and
artist writes and selected follows.

For a disposable HTTPS deployment, separately check real email delivery,
popup cancellation and return, refresh across tabs, phone reauthentication
and SMS, disabled registration and partial follow failures. Confirm a
returning owner skips setup and a failed sign-out shows an error. Never
use production or staging accounts for these checks.

## Dashboard, editing and settings

The onboarding Chrome suite also opens Account through the shared header,
switches sample roles, checks a followed artist, cancels a name change,
saves a biography and genre or campus status, then reloads preferences.
Check that hiding an artist biography removes it from the public preview
while keeping the owner field. Configured fixtures return a version conflict
before accepting an edit and simulate revocation of a second device.

On a disposable HTTPS environment check private image limits and removal,
disabled modules, partial report coverage and the fan library cursor.
Confirm an artist edit never sends institution_id. Open two tabs and save
different edits to the same version. The second submission must report
a conflict and leave the saved profile intact. Check a revoked device
can no longer load private resources. Verify notification preferences
survive sign-out and another login. Sample mode cannot validate delivery,
provider identity or server authorization.

## Artist studio

After building apps/web run `node tests/studio.mjs` there with Chrome.
At 320 and 390 pixels, check the fan redirect, artist dashboard links,
track preview, draft reload, review, feedback, approval and editing.
The profile preview must exclude the changed title and pending provider.
Archive then restore to a private draft. At 1280 pixels intercept the
configured routes locally. Check the creation UUID, version conflict,
rights declaration, withdrawal, absence of demo decisions and restore
of a published release. Unit tests cover metadata retention, draft locks,
chart fixture protection and track URL validation.

On disposable HTTPS infrastructure separately verify image validation
and upload, private ownership across two artists, link preview expiry,
consent and scheduled cancellation. Confirm a stale version cannot
overwrite another edit. No live provider, staff or object storage calls
are required for the browser fixtures.

## Artist and song reports

After building apps/web, run `node tests/analytics.mjs` there with Chrome.
Unit fixtures match the prototype's 7-day, 28-day and 12-week totals
and reconcile campus, song, trend and destination counts. Check missing
coverage, negative growth, withheld values, CSV escaping and wrong scopes.

The browser suite exercises the fan redirect, artist dashboard and studio
links, metric selection, responsive controls, exact comparisons, CSV
download and untracked releases at 320, 390 and 1280 pixels. Configured
fixtures intercept private requests, check the export mutation header
and scope, and deny a subsequent read. No provider counters are used.

On a disposable HTTPS deployment verify M13 coverage boundaries, separate
artist permissions, secondary credits, withheld groups, expired selections
and access loss between creation and download. See [M13](../modules/analytics.md).

## Notifications

Run `node tests/notifications.mjs` from apps/web after building. At 320,
390 and 1280 pixels check the signed-out header, bell, individual toggles,
mark-all and empty Unread view. Reload after muting a topic, preserve
previous messages, preview a campus chart and switch roles. Verify the
artist inbox can open a studio release. The studio suite also follows
a publication alert back to the exact song. The onboarding suite covers
settings navigation and retained switches.

Configured browser fixtures check account isolation, pagination, the
first-page cutoff above the safe integer range, stale open destinations
and version conflicts. On a disposable HTTPS deployment separately
verify delivery across sessions, suppression at delivery, unavailable
targets, disabled switches, role loss and retention using the
[M12 guide](../modules/notifications.md).

## Artist verification · 20 December 2026

Run `node tests/verification.mjs` from apps/web after building. Check
signed-out redirects, fan exclusion, artist dashboard navigation, sample
approval, reload, settings, inbox deep links and reset at 320, 390 and
1280 pixels. Use local fixtures for missing, false and true artist badges.
Confirm configured requests are read-only and simulation is absent.
Also mute Student verification in sample preferences and check that the
next status change adds no alert. Switch campuses and confirm the previous
campus approval does not apply.

## Music platforms · 20 December 2026

Run `npm test` and `node tests/platforms.mjs` in apps/web after building.
Check artist-only access, settings navigation, consent denial, approval,
expiry, cancelled and confirmed disconnect, reload, profile URL rejection
and removal, and studio suggestions at 320, 390 and 1280 pixels.
Local API fixtures cover primary selection, disconnect, the consent URL
and preserving sibling URLs on profile replacement. No real OAuth consent
or provider calls are required. For a deployment check, follow the
[M06 guide](../modules/integrations.md) and verify disabled connections
leave manual links usable and a profile conflict requests a reload.

## Song linking and ownership · 20 December 2026

From apps/web run `npm test`, `npm run build`, `node tests/song-links.mjs`,
`node tests/studio.mjs` and `node tests/platforms.mjs`. Use local fixtures.

- At 320, 390 and 1280 pixels, match a pasted recording to City Lights,
  simulate review, select a preferred link, reload and try a URL alias.
  Follow the duplicate to its song and unlink it. Check After Hours shows
  separate sample metrics, hidden likes and an expired connection.
- Check a connected sample suggestion requires confirmation. Pending links
  stay out of the public preview. Saving and publishing remain separate.
- In configured mode check the connected video suggestion, declaration,
  evidence request, versioned resubmission, conflict and explicit retry.
  Verify unlink uses the latest version and no staff approval action appears.

## Reports and appeals · 20 December 2026

Run `npm test`, `npm run build` and `node tests/moderation.mjs` from apps/web.

- At 320, 390 and 1280 pixels, submit a sample credit correction, reopen
  the pending receipt, submit a rights dispute and verify the browser
  saves neither the email nor the explanation. Check a sample artist can
  appeal a changes-requested submission and reload its pending receipt.
- Use local API fixtures for a guest privacy concern, signed-in credit
  receipt, versioned private reply, rejected appeal submission and eventual
  outcome. Verify guests have no status link and stale writes show an error.
- In a configured deployment check disabled intake, expired deadlines and
  access from a different account using the [M14 guide](../modules/moderation.md).
  Never use real evidence or live provider accounts for these checks.

## Staff moderation · 20 December 2026

Run `npm test`, `npm run build` and `node tests/staff.mjs` in apps/web.
Use fictional cases and local API fixtures.

- At 320, 390 and 1280 pixels, navigate from settings, filter overdue work,
  triage, assign, investigate and request information. Review an appeal,
  overturn the decision and check the intake list. Approve a separate
  pending proposal. Confirm session storage excludes the entered reason.
- Confirm denied access prompts verification. Check that opening the
  dashboard makes no evidence requests, a 409 hides prior details and
  a refreshed proposal sends the updated version and opaque audit header.
  Check that sign-out followed by direct case navigation hides evidence.
- For deployment acceptance, use the disposable [staff procedure](../modules/staff.md)
  with distinct authorized reviewers. Verify actual session expiry, role
  revocation, audit writes and independent enforcement in [M14](../modules/moderation.md).

## Staff administration · 20 December 2026

From apps/web run `npm test`, `npm run build`, `node tests/administration.mjs`
and `node tests/staff.mjs`. Check the staff navigation at 320, 390 and
1280 pixels. Exercise a temporary resource grant, independent review,
invitation acceptance, revocation and filtered audit history using fictional
accounts. Test the global owner constraint, permitted scopes and rejected
references. Use local API fixtures for stale principal versions, audit
pagination and denied reads. Check that no private fields survive denial.

For deployment acceptance use the [M15 procedure](../modules/staff.md)
with distinct verified accounts and a disposable database. Verify final
owner protection, invitation expiry, session invalidation and audit writes.

### Operations, alerts and incidents

After the production build, run `node tests/operations.mjs` in apps/web.
At 320, 390 and 1280 pixels follow staff links, queue a sample retry,
review an alert and reload, then open a severity 2 incident and progress
through containment, restoration and closure. Filter closed incidents
and confirm the timeline ends at version 4 without further actions.

Local API fixtures cover missing heartbeat, exact attempt binding, the
exclusive alert cursor, review reference, denied reads and version conflict.
For deployment checks follow [M15](../modules/staff.md) on disposable data.
Verify independent review and owner-only transitions with distinct operators
and confirm that the worker rejects obsolete recovery requests.

### Chart preparation and publication

After the production build run `node tests/publication.mjs` in apps/web.
Check staff navigation and a fictional correction at 320, 390 and 1280
pixels. Load the returned ID, inspect placements, confirm independent
review and check the preview receipt. Local fixtures exercise the checksum,
audit header, conflicts, denial and repeated publication responses.

On a disposable deployment follow [M09](../modules/charts.md). Verify that
activation is prospective, preparers cannot self-approve, changed evidence
blocks publication and corrections preserve the original public URL.

### Staff ranking

Run `node tests/ranking.mjs` in apps/web after building. At 320, 390
and 1280 pixels open simulations from chart management, inspect points,
switch to excluded entries and append a fictional event review through
staff navigation. Local fixtures cover retries, page offsets, stale
history and denied reads. Unit tests cover Lagos cutoffs, event ID limits
and restoration choices.

Use the [M08 checks](../modules/ranking.md) on disposable data for worker
processing, ownership conflicts and frozen input isolation. Confirm that
no public edition or award changes when a simulation completes.

### Staff medals and awards

Run `node tests/awards.mjs` in apps/web after the production build.
At 320, 390 and 1280 pixels verify pending and approved revocations,
reconsideration and a sample correction handed to edition review.
Local fixtures check the approval header, denial, conflict and correction
request. Run tests/browser.mjs and tests/publication.mjs for regressions.

On a disposable deployment use [M15](../modules/staff.md) and
[M10](../modules/badges.md) to verify reviewer independence, expiry,
changed commands, legacy holds, pin removal and worker reconciliation.

### Staff music submission review

After the production build run `node tests/submissions.mjs` in apps/web.
At 320, 390 and 1280 pixels inspect a possible duplicate, begin review,
load artwork and approve immediately. Schedule a second release and
request changes on a submission missing artwork. Local fixtures check
a versioned rejection, conflict, object URL cleanup and denied preview.

For deployment checks follow [M05](../modules/music.md) on disposable
data. Verify self-review denial, inactive credits, missing artwork,
disabled scheduling, worker publication and withdrawal during review.

### Platform ownership and competing links

Run `node tests/claim-review.mjs` from apps/web after the production build.
At 320, 390 and 1280 pixels filter competing songs, switch the selected
claim, confirm attribution and verify that the other song cannot take
the recording. Request evidence after refresh. Local API fixtures cover
cross-page comparisons, version and audit headers, conflict and denial.
Run tests/staff.mjs and tests/song-links.mjs for adjacent workflows.

Use [M06](../modules/integrations.md) with disposable data to verify
reviewer independence, concurrent confirmations, provider pauses and
owner feedback. Verify that revocation preserves the recording assignment.

### Editorial discovery picks

After building, run `node tests/editorial.mjs` in apps/web. Follow staff
navigation, search and propose an artist at 320 pixels, a song at 390 and
a campus at 1280. Check the preview destination and simulated approval.
Local API fixtures verify author restrictions, expiry, the bodyless
approval request, conflict and denied access. Run tests/browser.mjs and
tests/staff.mjs for public and staff navigation regressions.

Use the [M11 checks](../modules/discovery.md) on disposable data to verify
independence across sessions, concurrent approval and removal from Explore
when the window closes or the target becomes hidden.

### Support account lookup

After the production build run `node tests/support.mjs` in apps/web.
At 320, 390 and 1280 pixels follow staff navigation, switch sample accounts
and finish a lookup. Local fixtures check the case header, cancellation,
unmasked data, missing records and denied access. Unit tests reject extra
fields, malformed masks and mismatched accounts.

On a disposable deployment follow [M15](../modules/staff.md). Check fresh
authenticator proof, support scope, denied reads and the audit reference.
Confirm that contact data stays out of audit summaries.

## Offline charts

From `apps/web` after a production build, run `node tests/offline.mjs`.
CI uses Chrome on loopback with a disposable edition fixture.

- Check manifest launch mode and icon dimensions. Wait for worker control
  and turn off the network. Follow the offline banner and reload Charts.
- Reconnect, switch tabs and navigate through six editions. Confirm five
  remain, select another copy, check accessibility and clear the list.
- Open a published edition. Check that an unrelated query value stays
  out of storage. Disconnect, revisit the edition and verify revision,
  points and safe rendering of markup-like names as text.
- Confirm only the static reader is in Cache Storage. Check private pages
  and API requests fail offline. Test missing, expired and damaged data.
- Before deployment, manually install on target devices, relaunch in
  airplane mode and verify an updated reader takes over after old tabs
  close. Check browsers with storage disabled and previously installed
  workers separately. Use a fresh origin for development.
