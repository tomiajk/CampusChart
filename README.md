# CampusCharts

For the Next.js and Go handoff, see [Phase 19 local acceptance](docs/testing/phase-19-30.md),
[local startup](docs/testing/phase-19-2.md) and the [API and capability register](docs/testing/phase-19-1-api.md).

Open `index.html` in a browser. The rankings, chart dates and performance series are fixtures. No build, API or sign-in service is required. The Figma plugin runs separately.

## How a screen is built

The HTML shell owns the header, main content area and shared dialog. Classic scripts share a global scope so inline event handlers can call their functions. Keep the script order in the shell, especially the icon path additions and final call to `route()`.

| File | Responsibility |
| --- | --- |
| `js/charts.js` | Chart data, portrait cropping, filters, search, following list, navigation tabs and shared dialog |
| `js/profiles.js` | Artist and song details, follow and reaction controls, medals and streaming links |
| `js/account.js` | Browser storage, role switching, dashboard, statistics, account forms and liked items |
| `js/sharing.js` | Medal preview, PNG conversion, native sharing and download fallback |
| `app.js` | History entries, deep links, scroll restoration and startup |
| `charts.css` | Base rules, navigation, chart layouts and filters |
| `profiles.css` | Detail pages, account screens and share cards. Loaded second to override shared rules. |

Use `go()` for the main tabs and `navigate()` for detail links. For example, `#song/2/0` opens artist 2's first track. The router restores the previous chart context before drawing the detail view. Account URLs such as `#me/edit` dispatch through the screen map in `accountPage()`.

## Changing the demo

- Artist IDs are zero-based positions shared by the data arrays, ranking orders, stored reactions and the nine tiles in `artists.png`. Changing the lineup also requires checking the route bounds in `app.js`, the crop math in `pic()` and the award and track tables. Artist zero represents the editable artist.
- Chart filters stage edits in the dialog. Apply commits them. Campus filtering changes the displayed rank while the score still uses the full order.
- The browser stores follows and reactions in `cc.library`, profiles and settings in `cc.profiles.v1`, and the selected role in `cc.view`. When storage is unavailable, changes last only for the current page session. Saved platform links do not authenticate with streaming services.
- The remaining root PNGs are reference previews. Keep the portrait sheet next to `charts.css` because its URL is relative to that stylesheet.

## Figma plugin

Import `CampusCharts-Figma/manifest.json` as a development plugin. Run it on a copy of the existing app flows page. It rebuilds children of matching frames and expects the original image hash and shared keys including `home`, `filters` and `after`. It creates static filter variants, then connects the prototype links. The ZIP packages the plugin folder only.

## Verification

From the project root, run `node tests/smoke.cjs` with Node.js 18 or newer. It checks script order, rendering with a minimal DOM substitute, ranking behavior, account views, share markup and plugin syntax.

For browser checks, apply a campus filter, open a song and go back. Verify that the filter survives. Follow an artist, reload with storage enabled and check Following. At mobile and desktop widths, preview a medal and save its PNG. Verify plugin interactions separately in Figma.

## Onboarding prototype

Open `index.html` with a fresh browser profile or use **Profile → Settings → Replay onboarding**. Use `#auth` to preview account access. The `#welcome` route requires demo verification before setup. Shared public chart links remain accessible.

- `js/onboarding.js` keeps role, profile fields and follow selections in memory until the final action. Back preserves draft edits. Browse charts exits without applying them and remembers the visit.
- Fans choose a campus and can follow local artists. Artists edit the demo artist at index zero, including their stage name, genre and optional bio. The portrait, tracks and statistics are still sample data.
- `onboarding.css` controls the responsive portrait layout and form. Completion uses `cc.onboarded` alongside the existing browser storage keys. No real account is registered.
- With Chrome installed and `playwright-core` available to Node, run `node tests/onboarding.cjs` for isolated email, phone and Google demo browser checks.

The agreed staging and production architecture is in [AGENTS.md](AGENTS.md).

Use sample contact details only. The access flow in `js/access.js` shows a six-digit demo code on screen or simulates a Google account. The single local profile uses `cc.identity` for matching and `cc.signedOut` for session state. Real verification requires backend integration.

## Artist platform prototype

Sign in and open **My profile → Preview as → Artist**. The **My music** section uses the current local artist. New profiles start with a simulated student check, one connected YouTube account, an expired SoundCloud connection and two versions of After Hours. The student row toggles the campus check. Public profile URLs remain separate from account verification.

1. **Connect platforms** (`#me/connect`) shows each provider’s access, metrics and state. Simulate denial, approval, expiry or disconnection. Disconnection preserves song URLs.
2. **Add song** (`#me/add`) accepts a public HTTPS track URL or an import from the sample catalogue. Try importing Night Bus, reconnecting SoundCloud and importing its Night Bus version. Both belong to one song. Duplicate detection compares provider and track ID across the library.
3. **Song detail** (`#me/release/0`) shows source-specific counts and freshness. Sample Listen buttons explain that fictional recordings have no audio. Pasted URLs open externally. Preview review simulates a manual ownership decision, including Topic uploads. Approval cannot create missing metrics.

The browser stores the artist's campus check, provider states and songs under `user.studio`. Each song owns a list of versions with a provider, canonical key, optional URL, review state and optional sample metrics. The demo checks URL structure only. Unknown metadata, hidden counts and unavailable values remain explicit. No ranking formula changes. New songs start as drafts. Approved releases appear on the public artist profile. Chart placement remains independent.

### Integration references

- [Google OAuth](https://developers.google.com/youtube/data/guides/authentication) and [YouTube videos](https://developers.google.com/youtube/data/reference/rest/v3/videos) cover channel access and per-video metrics. [Topic channels](https://support.google.com/youtube/answer/7636475) are automatically generated. Allow manual links. [YouTube policy](https://developers.google.com/youtube/terms/developer-policies-guide) restricts combining data into cross-platform metrics.
- [Audiomack](https://audiomack.com/data-api/docs) documents authenticated requests and play counters. Keep connection access disabled until developer credentials are approved.
- [SoundCloud](https://developers.soundcloud.com/docs/api/) documents OAuth 2.1 with PKCE and Artist Pro for developer registration. Check [API terms](https://developers.soundcloud.com/docs/api/terms-of-use) before using data in production.
- [Spotify tracks](https://developer.spotify.com/business/documentation/web-api/reference/get-track) and [Apple Music](https://developer.apple.com/documentation/applemusicapi) are link-only here. [Spotify Personal tier](https://developer.spotify.com/blog/2026-12-08-updates-to-spotify-for-developers) has a five-user limit.

Run `node tests/smoke.cjs` for URL and routing checks and `node tests/studio.cjs` with Playwright Core and Chrome for the artist workflow.

## Chart methodology

[Living product requirements and decision history](docs/requirements.md) define what can influence rank. Only eligible activity on CampusCharts counts. The current prototype displays sample points and rankings. No live scoring weights have been selected.

## Music submission and management

Open **My profile → Artist → My music → Add song**. Import a sample, paste a full track URL, or choose **Enter details without a link**. For linked tracks choose **Complete submission** on song detail. Save a draft or review the credits and submit. Use **Simulate review** to request changes or publish. View approved releases on the public artist profile.

`js/releases.js` handles draft validation, approval snapshots, archiving and credit reports. The original three chart fixtures have fixed titles and remain on the chart. New releases can be archived and restored. All review actions, including attribution reports, are browser-local. No external lookup or submission is sent.

Run `node tests/releases.cjs` with Chrome and Playwright Core for the mobile and desktop release workflow.

## Chart history

Use the arrows beside the chart date or select the date to open the archive. Open an artist or song, tap a point on the graph or select a row under **Compare all editions**. Switch between nationwide and campus statistics, then use **View this chart** to open that edition.

`js/history.js` generates deterministic sample editions and computes performance through the selected date. Each artist has at most one charting song per edition in this small fixture. The prototype applies the current campus across its sample history. Production requires immutable published snapshots. Run `node tests/history.cjs` with Chrome and Playwright Core to verify date navigation and mobile layout.

## Notifications

Select the header bell after signing in. Use All or Unread, open a message to visit its destination, or use the dot to change read state. The gear opens preferences, also available under Profile → Settings. **Preview sample alerts** creates a local example for an enabled topic.

The browser stores each role’s messages and muted topics under `user.inboxes`. Submission decisions, link approvals and student verification changes create alerts during the demo. A first publication can notify the fan preview when it follows the local artist. Chart publication, rankings and medal events are examples. No external messages are sent.

Run `node tests/notifications.cjs` with Chrome and Playwright Core for read states, role separation, navigation and preference checks.

## Campus pages

Choose **Campuses** or open `#campus/FUTA`, `#campus/UNILAG` or `#campus/OAU`. The campus switcher changes the URL without editing the profile. Select a row for details, **Full chart** for the weekly ranking or a past champion for the original edition.

`js/campuses.js` reads the chart archive and published release snapshots. Campus colours and waveforms are original sample branding. Release dates for catalogue fixtures are illustrative. Run `node tests/campuses.cjs` and `node tests/releases.cjs` with Playwright Core and Chrome to check navigation and publication visibility.

## Explore and discovery

Open **Explore** or `#explore`. Search the catalogue, choose a genre or filter by campus. Use All, Artists, Songs and Campuses to narrow results. Clear recent removes saved searches. The trending terms are curated examples. For you uses local likes, follows and campus membership, independently of the chart archive.

See `js/explore.js` for search, query history and recommendations. The rising artist list and new releases use the shared campus helpers. Run `node tests/explore.cjs` and `node tests/releases.cjs` with Playwright Core and Chrome.

## Fan engagement

Use **My profile → Fan**. Select **Save song** on a song or **Add to favourites** on an artist. The library keeps these collections separate from likes and follows. Select **My activity** for this year’s history and genre breakdown. The recap banner opens the preview with Vinyl, Mint and Orchid styles.

`js/fans.js` stores collections, dated actions and earned achievements under the local profile. Actions count once per item and type per year, even if removed later. Existing undated reactions are available in the library but do not create historical events. Outbound song links are not proof of listening. `js/sharing.js` prepares both medal and recap PNGs.

Run `node tests/fans.cjs` with Playwright Core and Chrome for mobile and desktop collection, medal and download checks.

## Artist analytics

Open **Profile → Artist → Artist analytics** or `#me/analytics`. Choose a time range, then select a metric to update the trend and campus breakdown. Choose a song in **Song performance** to inspect it or use **View song analytics** on a release. **Export CSV** downloads the current report.

`js/analytics.js` supplies deterministic daily fixtures for the original three songs, ending 14 December 2026. The profile trend and detailed report use those same buckets. Daily and weekly charts compare equal-length windows. Link clicks represent sample CampusCharts outbound actions, including service searches. No external streams, API counters or real visitor telemetry are included. New releases have no fabricated data.

Run `node tests/analytics.cjs` with Chrome and Playwright Core for layout, totals, navigation, missing data and report export checks.

### Account management

Open Profile → Settings for contact changes, Google linking, sample sessions,
privacy, artist setup and local deletion. In Edit profile, choose a photo or
artist cover, adjust the crop, then use Save changes. After logout, Recover
account accepts the saved email or verified recovery phone. Use the displayed
demo codes. No messages are sent and no remote accounts or devices are modified.

The account screens live in `js/manage.js` and `manage.css`. Run `node tests/manage.cjs`
with playwright-core and Chrome to exercise them in an isolated browser context.

## Go staging backend

See [backend guide](docs/backend.md) for module switches, PostgreSQL setup,
badge rules and the proposed data model. The [HTTP contract](contracts/openapi.yaml)
is separate from the directly openable browser prototype.

## Phase 18 web app

See the [Phase 18 completion review](docs/testing/phase-18-completion.md)
for the regression scope, audit outcomes and outstanding release checks.

### Install and read charts offline

From `apps/web`, run `npm ci`, `npm run build` and `npm start`. Use localhost
or HTTPS on a dedicated origin. The production build registers the service
worker. Use your browser's Install or Add to Home Screen option where
available. Installation is optional for offline reading.

Open a chart online first. In connected mode, open an edition from Latest
charts. Use **Offline charts** below the chart or reopen the app without
a connection. The reader shows up to five recent charts for seven days,
including sample charts, on this browser profile. Anyone using that profile
can see them after sign-out. Use **Clear offline charts** to remove them.
Choose **Try live charts** once connected to check for changes.
See [PWA checks](docs/testing/phase-18.md#offline-charts).

### Web development

The [responsive design and accessibility audit](docs/testing/phase-18-accessibility.md)
describes the mobile and desktop checks included in web CI.

See the [frontend completeness audit](docs/testing/phase-18-completeness.md) for route coverage, prototype differences and open workflows.

The [Next.js chart reader](docs/architecture/web.md) lives in apps/web.
From that directory run `npm ci` then `npm run dev` with Node 22 or 24.
Open http://localhost:3000. The default view uses labelled samples.
Set `CC_API_ORIGIN=http://127.0.0.1:8080` in apps/web/.env.local and restart
to read a local API with charts.current enabled. The server uses public
GET requests only. Keep the repository root artists.png available during
builds for the sample portraits. See [web checks](docs/testing/phase-18.md).

Open an identified artist or song from its chart name. In sample mode try
`/artists/sample-0` and `/songs/sample-0`. Follow, reaction and save controls
use local preview storage. With CC_API_ORIGIN set, the same routes accept
public UUIDs only. Enable public artist and song reads in the local API for
linked placements. The restricted chart reader alone cannot supply names.

With same-origin /v1 routing and the corresponding M07 capabilities, sign
in to follow, like or favourite artists and like or save songs. Select an
active action again to undo it. Check the fan library in Account and
recent releases in Following.

## Explore and Following

Signed-in listeners can see **For you** on Explore. The sample uses the
preview campus. Connected recommendations and recent queries depend on
account preferences. Open Privacy in Settings to turn suggestions off,
pause search history or clear recent searches.

Use the shared Charts, Explore and Following navigation. On narrow screens
it sits at the bottom. In sample mode search by artist, song, campus or
genre at /explore. Follow an artist from their profile to populate
/following. The last five selected sample searches stay in session storage.

With CC_API_ORIGIN set, [M11](docs/modules/discovery.md) supplies public
discovery and search. Following requires an existing same-origin M01
session and the private following capability. Use HTTPS outside loopback.
Search terms and filters are present in URLs. Keep query strings out of
access logs.

Open /campuses from the shared menu or select a campus in Explore.
In sample mode try /campuses/FUTA, /campuses/UNILAG and /campuses/OAU.
Use Past champions to open a historical artist or song chart.
In API mode the directory requires M03 public institution reads and
campus highlights require M11 institution discovery. Full chart links
open M09 editions. No sign-in is required for campus browsing.

## Chart filters and history

Open Charts and choose Filters to stage campus and period changes.
Apply commits them. Escape discards the draft. Select the date to browse
editions, or use the arrows and Latest. Sample URLs preserve tab, period,
campus and edition. For example, /?tab=songs&period=1&campus=FUTA&edition=1
opens the previous monthly song chart at FUTA. Campus full chart and
champion links use the same reader. Sample artist and song pages let you
compare ranks across editions and reopen a selected chart.

With CC_API_ORIGIN configured, filter the current page of official chart
summaries. The API returns up to 50 summaries per page. Open an edition
to browse its series when charts.history is available. Use Older history
and Newer history to switch archive pages, then pick a date.

## Medal collections

Open an artist or song and select a medal for its details, or choose See
all for the collection. Try /artists/sample-0/medals or /songs/sample-1/medals.
Select Share medal in sample mode, choose Vinyl, Sunburst or Lilac, then
Share or Save PNG. Unsupported native file sharing downloads the card.
Cancelling the share sheet leaves it on screen.

With CC_API_ORIGIN configured, public timelines use badges.collections
and optionally badges.catalogue for display titles. These collections
are read-only. Production award sharing remains disabled.

## Fan and artist accounts

Choose Sign up or Sign in in the shared header. Try /sign-up with a
fictional email, enter the displayed sample code and pick a role. Fans
can follow campus artists. Artists can add a genre and bio. Open /account
to sign out. Sample mode keeps one preview profile in browser storage,
including the email, until replaced or cleared. The Google chooser and
codes are simulated. Use fictional details only.

From Sign in, choose Recover account. Use a verified email or prove access
to a recovery phone and then a replacement email. Enter a second factor
if enabled. Manual review takes a reachable email and grants no access.
Preview mode simulates recovery against the saved profile only.

With CC_API_ORIGIN set, also route /v1 on the web HTTPS origin to Go.
Follow the [identity setup](docs/modules/identity.md) for delivery,
cookies and Google callback configuration. Phone setup in this mode
starts from Account after profile creation and requires reauthentication.
See [browser checks](docs/testing/phase-18.md).

## Dashboards and settings

Open an artist or song in My library and use **Back to My library** to
return to the collection and page in the same tab. In connected mode,
open **My activity** for recent views and music links or **My medals**
for the private timeline. Artists can choose a profile slot for active
artist medals. The yearly recap offers an owner-only PNG download.

Connected fans can choose **Add artist profile**. Both profiles share
the username and campus. To reframe a newly chosen photo or cover, use
Crop, adjust zoom and position, apply the crop and save the profile.

Connected account deletion requires typing DELETE and verifying a fresh
code. The service hides the profile and revokes sessions. To cancel within
30 days, sign in again and choose the restoration option on Account.
Always use disposable local fixtures for lifecycle tests.

After signing in, choose Account in the header. On /account fans can
open library collections, recap and achievement progress. Artists can
review music and open their public profile and medals. Use Edit profile
(/account/edit) or the gear (/account/settings) to change personal details,
privacy, devices and alert preferences. Reduced motion applies in this
browser. Sign-out is available on the dashboard and in settings.

In sample mode, Preview as switches between two local role profiles on
one demo account. Try saving a song and returning to the fan library.
The recap and milestones reflect current browser selections. Artists
preview their own changes privately alongside Kayo's example catalogue.
Sample images are limited to 1 MiB each and browser storage limits apply.
Use only fictional contact details and disposable pictures. Deleting the
demo account leaves browser-wide collections and recent searches intact.

## Artist studio

Sign in as an artist or switch to the Artist preview from Account.
Open Artist studio at /account/studio or choose Add song on the dashboard.
Save a draft with a title, reopen it from My music, and complete the genre,
language, credits, date and rights information. Review submission saves
the draft. Submit release requires an explicit declaration.

Try a sample import under From connected accounts, paste a track URL,
or enter details manually. In sample mode use Preview review to return
the song for changes or approve it. Check Public profile from Account to
see approved releases. Archive hides a release. Restore as draft keeps
it private until another approval. The original chart songs retain their
identities. Demo data lives in the local artist profile.

With CC_API_ORIGIN set, follow the [M05 guide](docs/modules/music.md) and
[M06 guide](docs/modules/integrations.md). Enable terms, drafts and
submissions for the core workflow. Upload artwork for approval and link
versions after saving. Go controls review, schedules and visibility.
Restoring a configured release republishes its eligible approved revision.
Simulated provider connections and reviewer decisions are preview-only.

## Artist and song analytics

From Account or Artist studio choose Artist analytics. Open a song in
Song performance or choose View song analytics on a studio release.
Use 7 days, 28 days or 12 weeks to compare equal windows. Select a metric
to update the chart and expand Compare days or Compare weeks for exact
values. All songs returns to the overview with the selected window.
Export CSV downloads the current report.

The sample ledger ends on 14 December 2026. Only the original three
recordings have history. New sample songs show Analytics unavailable.
With CC_API_ORIGIN configured, follow [M13 setup](docs/modules/analytics.md).
Configured reports use authenticated aggregates and server exports.
Audience breakdowns depend on permissions and coverage. Show likes and
saves requests the visible top songs' reports only when selected.

## Notifications

Sign in, then use the bell in the header or Notifications in Account
settings. Open /account/notifications to switch between All and Unread.
The envelope toggles read status. Open a row to mark it read and follow
its destination. Use the sliders or Account settings to reach
/account/notifications/preferences.

In sample mode, Preview sample alerts adds an enabled topic to the
current profile. Follow an artist to try new music alerts. Switch
profiles from Account to see independent read states and preferences.
Studio submissions and review decisions also update the artist inbox.
Only simulated in-app alerts are created.

With CC_API_ORIGIN configured, use the [M12 guide](docs/modules/notifications.md)
for independent inbox, preference and delivery switches. Account alerts
have their own view. The bell shows the active role's count. Refresh
inbox to fetch newly delivered messages.

### Artist verification preview

Open Artist verification from the artist dashboard or Verification status
from account settings. In sample mode, simulate or reset approval for the
current campus. With CC_API_ORIGIN configured, status reads the public
artist identity badge. Applications and student evidence remain deferred.

### Connected music platforms

Open /account/platforms from My music or artist settings. The sample
YouTube and SoundCloud controls simulate consent, expiry and disconnect
on this device. Public artist URLs and song links are separate.

Configured YouTube access requires the [M06 deployment](docs/modules/integrations.md)
and fresh authentication. Complete Google consent in the new tab. The
existing callback displays a JSON result. Returning focus to the platforms
page refreshes connections. Use Refresh connections if the tab remained
active during consent or the result has not appeared.

### Song linking and ownership review

Open Link a track in the [artist studio](http://localhost:3000/account/studio)
or Platform versions from Connected music platforms. In sample mode, paste
a public recording URL or choose a connected track, then match an existing
song or enter new song details. Open After Hours to compare sample YouTube
statistics and an expired SoundCloud connection.

Configured artists save a draft first. Open the song and choose Link
version. A connected YouTube video suggestion still requires a declaration.
Refresh versions to see [M06](docs/modules/integrations.md) review feedback
or resubmit requested evidence. Release review remains separate.

### Reporting, ownership disputes and appeals

Use Report artist or Report incorrect attribution on a public page.
Dispute ownership opens a separate rights form. In the studio, open a
release to report a version or appeal a review that requested changes.
[Reports and appeals](http://localhost:3000/account/cases) is also available
from settings. Sample receipts stay in the browser. Use fictional details.

With CC_API_ORIGIN configured, follow the [M14 guide](docs/modules/moderation.md).
Keep the receipt link for each signed-in report or appeal. The account view
lists affected-party decisions and information requests. Guest reporting
supports safety and rights issues by location without private status access.

### Staff moderation

Open Staff preview from account settings or visit the [moderation dashboard](http://localhost:3000/staff).
Overview shows the scoped queue. Cases filters it by queue, state and
deadline. Appeals lists cases awaiting assignment. Continue assigned
appeals under Cases. Open a case explicitly to read reports and history.

Sample mode uses fictional cases in the current tab, independent of
personal reports. Reset preview restores the examples. Configured access
requires the [staff session and roles](docs/modules/staff.md) and
[moderation permissions](docs/modules/moderation.md). End staff session
leaves the ordinary account signed in.

### Staff administration

Staff navigation links to [Administration](http://localhost:3000/staff/admin),
[Roles](http://localhost:3000/staff/roles) and
[Audit logs](http://localhost:3000/staff/audit). The preview uses fictional
staff accounts in the current tab. Use fictional IDs and change references.

For configured access, follow the [M15 guide](docs/modules/staff.md).
Propose a role from an existing grant or invite a new verified account.
A different administrator reviews the proposal. Provide the approved
invitation ID privately to its recipient. The recipient can accept from
account settings before opening their first staff session. Audit logs
require auditor access. Filters apply to the current page.

### Staff operations

Open /staff/operations from staff navigation to check the worker heartbeat,
mail backlog, enabled modules and provider status. Follow Security alerts
to review outstanding alerts or Incidents to open a case and track recovery.
Use a business reference for each action. A queued retry still needs worker
processing. Without CC_API_ORIGIN, the browser uses fictional examples in
the current tab and substitutes sample references.

### Staff chart publication

Use /staff/charts to prepare a closed Lagos period or a correction. Give
the proposal ID privately to another publisher. At /staff/charts/review,
load the ID, check placements and any public notice, then approve with a
separate audit reference. See [chart setup](docs/modules/charts.md).
Without CC_API_ORIGIN the preview simulates both roles, substitutes fictional
IDs and notices and keeps only the last proposal in the tab. It never
changes public charts.

### Staff ranking

From chart management open /staff/ranking to queue a private simulation
or load results by run ID. Use /staff/ranking/integrity for event and song
reviews. For [M08 setup](docs/modules/ranking.md) enable the appropriate
staff and worker capabilities. Without CC_API_ORIGIN the preview uses
fictional scores and substitutes sample evidence. Reload to reset it.

### Staff medals and awards

Open /staff/awards from staff navigation. Search active public medals by
artist or song UUID, or enter an award number from a case. For revocation,
share the approval ID, exact reason, award number and audit reference
privately with a different awards reviewer. Reconsideration releases a
manual hold for worker review. Placement corrections require a publisher.
See [M10](docs/modules/badges.md) and [M15](docs/modules/staff.md).

Without CC_API_ORIGIN, try 101–103 for revocation or 104 for reconsideration.
The preview simulates both reviewers. A fictional correction replaces the
latest sample proposal in the same tab for edition review.

### Staff music submissions

Open /staff/submissions from staff navigation to inspect a submitted song,
its credits and possible duplicates. Load the private cover before approval.
Use a separate audit reference for each action. Request changes or reject
with a reason for the artist. Approve now or schedule in Lagos time.
See [M05 setup](docs/modules/music.md) for review, artwork and scheduling.
Without CC_API_ORIGIN the page uses fictional submissions and prototype
portraits. Reload to reset decisions.

### Staff platform ownership

Open /staff/links from staff navigation. Load additional pages to include
more songs in a comparison. Inspect the artist, song, public recording,
evidence and unresolved reports before deciding. The owner sees the
feedback. Keep the audit reference separate. See [M06](docs/modules/integrations.md)
for provider switches and review permissions. Without CC_API_ORIGIN the
preview uses fictional claims and resets on reload.

### Staff editorial picks

Open /staff/editorial from staff navigation. Search for an artist, song
or campus, preview the Explore card and choose up to seven days in Lagos
time. Share the returned pick ID privately with a different editor. Use
Review placement to inspect that ID and approve with a fresh audit reference.
Enable discovery.search for target selection and discovery.editorial for
the [M11 workflow](docs/modules/discovery.md). Without CC_API_ORIGIN the
page simulates both editors in memory. Reload clears sample picks.

### Staff customer support

Open /staff/support from staff navigation. Enter the account UUID and
an opaque reference from the support case. The result shows the masked
email and account creation date. Clear the lookup before switching cases.
Use [M15 staff access](docs/modules/staff.md) with fresh verification.
Without CC_API_ORIGIN the page uses two fictional accounts. The preview
does not contact the staff service or create audit entries.
