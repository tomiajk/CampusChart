# Verified catalogue qualification

Run from infrastructure/local after building apps/web. Run these serially
against the harness's disposable PostgreSQL only.

```sh
node stack.mjs --test --production-web --catalogue-db
node stack.mjs --test --production-web --registration --founder --with-media --catalogue
```

## 20.9 • From verified registration to a release

Use verified.env, the Render API and worker grants, a temporary object directory
and local email sink. Check the founder's empty dashboard first. A different
artist signs up, creates a draft, attaches artwork, clears collaborator consent,
submits and schedules publication with an independent reviewer. Check the
five public renditions, archive, restore and abandoned upload cleanup.
A zero chart activation count requires independent approval of a simulation
before the first eligible period. Follow [publication](../modules/charts.md).

| Component | Verified staging | Disposable run |
|---|---|---|
| Web | Next.js proxy and secure session cookies | Production build over loopback HTTPS |
| API | cc_account_api and verified modules | Same grants and flags, generated session key |
| Worker | cc_account_worker with delivery and cleanup | Same grants, local sink and explicit worker ticks |
| Storage | Private R2 credentials on API and worker | Signed requests intercepted locally |
| Staff | Designated founder with separate staff session | Synthetic founder and independent reviewers |

Render application logs inspected on 2 January 2027 since the R2 rollout
showed two successful profile media uploads (201) and two successful private
image reads (200). No artwork POST was observed in that window. Do not infer
a live release, cross-account identity or cloud cleanup from those events.
No synthetic release or staff decisions should be written to the shared database.

## 20.10 • Manual links with provider authorization disabled

The catalogue run uses the actual verified switches. Check the in-page profile
link, Spotify URL normalization, persistence and removal. Confirm track versions
on Spotify, Apple Music, YouTube, SoundCloud and Audiomack. Test a rejected
host, private ownership evidence, resubmission, duplicate assignment, a stale
review, preferred destination changes, public ordering and unlinking.
Channel connection, import, refresh and provider analytics require separate
credentials and remain off. For local simulated consent and OAuth replay,
run node stack.mjs --test --production-web --providers-only separately.
Google login credentials must remain separate from channel credentials.

## 20.11 • Fan library on the verified release

Use the same catalogue command. The separate fan account follows the artist
at onboarding. Confirm follow changes, likes, saves, favourites, shares,
destination clicks and private history. The browser intercepts all external
navigation. Compare distinct analytics providers against a single eligible
daily outbound action. Test paused history, category clearing and anonymous
library rejection. Muting preserves follows. Blocking removes them and
requires explicit refollow after unblocking.

## 20.12 • Ranking and chart publication

The catalogue run adds a closed historical period in the disposable database
only. Its earlier activation and coverage allow review without waiting for a
new week. The database suite separately checks real prospective activation.
Use first-party likes from distinct accounts. Verify positions for eight,
seven and six supporters and exclusion for four. Verify private proposals,
independent review, stale checksum rejection and idempotent publication.
Exclude one source event through the integrity endpoint. Ensure the prior
edition stays public until approval, then confirm lower units, the same
edition ID, revision two and a single archive row. Read both live boards
and history in the browser. The worker calculates scores. Publication
requires a distinct reviewer after period close and is never backdated.

## 20.13 • Award eligibility and corrections

Use the same release and corrected edition. Check the artist's first release,
public medals and the fan's private collector milestone after three distinct
saves. Pin an award and verify its removal after disqualification. Restore
eligibility and check that the same award returns without a stale pin.
Replay the worker and compare collections to detect duplicates.

For staff revocation and reconsideration, reject self-approval and changes
to the approved reason. Require a second authorized reviewer. Confirm the
award stays hidden until reconsideration and worker processing restore it
exactly once. All changes use disposable accounts and local storage.

## 20.14 • Discovery and editorial review

Run node stack.mjs --test --production-web --integration-db for the entire
PostgreSQL integration package. Run node stack.mjs --test --production-web
for the browser scenarios. Use the verified registration command above to
check the deployed module manifest independently of the synthetic fixtures.
TestDiscovery checks campus and national thresholds at 10 and 20 selections,
independent approval and immediate disappearance of archived songs. The
browser scenario checks filters, suggestions, personalization and opt-out.

## 20.15 • Notification scheduling and delivery

Use --notifications-only for isolated replay. Check Monday at 18:00 in
Africa/Lagos and an account-specific digest bundle before advancing the
queue. The HTTPS sink simulates an ambiguous response. Require the same
delivery key and provider reference on retry. Check inbox counts across
devices, reconnection, stale preferences and sign-out. This does not send
messages through a real mail provider.

## 20.16 • Artist and audience reports

Use --analytics-only to compare daily view totals with ten listeners and
their thirty attributed interactions. Check suppression at nine listeners,
release comparisons and artist and song exports. Download each CSV twice,
validate each generation timestamp and compare all other rows with unchanged
source data. Reject listener identifiers and contact information.
Check cross-account denial and expiry.

## 20.17 • Case review and staff access

Use --moderation-only for reports, private evidence, enforcement, independent
appeal and visibility after reinstatement. Recheck access and notification
redaction after an overturn. TestModeration covers incomplete and complete
rights declarations. Use --staff-only to check independent grants, a fresh
staff session, immediate revocation and auditor-only access.

## 20.18 • Campus and account lifecycle

Run --membership-only for transfers and retirement. Run --lifecycle-only in
a fresh disposable cluster for deletion, restoration and artist deactivation.
Require a single active role after each transition. Check expired restoration,
revoked devices, preserved chart history and worker replay. Run --media-only
--with-release to verify storage cleanup. Run the full browser workflow
for recovery and cross-session isolation.
