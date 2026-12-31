# Phase 18.26 · Frontend completeness audit

21 December 2026 · Baseline `cae7c90` · [Phase 18 acceptance guide](phase-18.md)

**All 45 route patterns had an exercised entry point at the audit baseline.**
The two High findings below were addressed on 21 December 2026 with
[recovery and engagement checks](phase-18.md#recovery-and-connected-engagement).
The table preserves the original findings. Live delivery and deployment
configuration still require separate verification.
The [Phase 18.29 review](phase-18-completion.md) tracks each medium
finding against the implemented changes and remaining limitations.

## Scope and method

Compared the directly openable [prototype router](../../app.js), its
[21 account views](../../js/account.js), the [requirements](../requirements.md)
and [API contract](../../contracts/openapi.yaml) against the
[App Router](../../apps/web/src/app) and feature components. Staff tools
extend the product beyond the prototype. Their comparison baseline is
the staff contract and existing shared navigation.

| Area | Patterns | Entry points and coverage |
| --- | ---: | --- |
| Charts and discovery | 10 | Main navigation, campus directory and detail, artist and song pages and their medal collections, official editions |
| Access | 2 | Header sign-in and registration, with onboarding inside registration |
| Account | 13 | Dashboard, edit, settings, notifications and preferences, studio and release detail, analytics and song report, verification and status, platforms, cases |
| Staff | 20 | 18 navigation destinations, invitation acceptance from settings and case detail from the moderation queue |

The [Chrome inventory](../../apps/web/tests/completeness.mjs) checks 44
patterns at 390 pixels with guest, fan and artist fixtures. It samples
same-origin anchors, checks route patterns, follows representative dynamic
paths and checks reachability from Charts and Account across those states.
It also visits the studio creation path separately. No unknown internal
route, disconnected preview group or unexpected redirect remained in this
sample. The [public browser suite](../../apps/web/tests/browser.mjs) checks
the remaining `/editions/[id]` route with local API fixtures. Sample history
uses chart query parameters and intentionally has no official edition URL.

This is a route and source audit. An anchor can exist without being visible
to every role. The inventory does not click every control, validate every
record ID, prove authorization or compare every screen pixel by pixel.
No live accounts, providers, deployed worker or database were used.

## Findings and proposed acceptance checks

The following follow-ups are recommendations. They do not change the
approved scope, activate modules or authorize additional data collection.

| Priority | Finding and evidence | Acceptance check |
| --- | --- | --- |
| High | **Recovery has no complete entry from sign-in.** The prototype offers recovery in [manage.js](../../js/manage.js). [Access](../../apps/web/src/features/account/access.tsx) handles challenges and setup, but has no recovery stage or call to `/v1/auth/recovery`. Adding a phone in settings requires access first. | From a signed-out session, find recovery, handle an unavailable channel and verify the correct recovery outcome without revealing whether an account exists. |
| High | **Connected engagement stops at detail pages.** [Details](../../apps/web/src/features/details/details.tsx) renders Actions only for sample tiles. The [library](../../apps/web/src/features/account/dashboard.tsx) reads configured collections. A fan cannot complete the prototype follow, like, save or favourite loop from a configured detail page. | Use eligible first-party actions on a real-format fixture, verify state after reload in Library and Following, then undo. Keep unsupported reactions out of scoring. |
| Medium | **The account return path is lost.** Library links omit the originating collection. Detail pages fall back to Charts. The sample artist button says Save while the account collection is Favourite artists. | Open an artist and song from different collections. The in-page return control should restore the same collection and page. Use distinct favourite and save labels. |
| Medium | **Activity and recap are partial.** [Fan prototype](../../js/fans.js) includes dated activity, genre breakdown and a styled recap export. [Summary](../../apps/web/src/features/account/summary.tsx) renders counts and achievement progress. The sample recap counts current library entries. | Show dated activity separately from current holdings. Verify year boundaries, empty history and recap sharing with consent. |
| Medium | **Private medals and sharing are incomplete.** Prototype My medals and Share are owner views. Public collection routes and sample PNG sharing exist. The account shows progress but lacks a private award timeline and pin editor. | Check owner-only history, pin changes and removal. Keep configured sharing disabled until its privacy requirements are met. |
| Medium | **Discovery differs from the prototype.** [Explore](../../js/explore.js) includes For you. The [web sample](../../apps/web/src/features/discovery/catalogue.ts) supplies rising artists, releases and campuses. Recent-query controls in web Explore and settings are sample-only. | Verify a recommendation or intentional empty state, opt-out, history pause and clear, including reload. |
| Medium | **Account lifecycle differs by mode.** [Settings](../../apps/web/src/features/account/settings.tsx) folds security, sessions and privacy into panels. Demo deletion and dashboard role switching do not provide configured deletion or fan-to-artist conversion. The [profile editor](../../apps/web/src/features/account/edit.tsx) lacks the prototype crop adjustment. | Confirm supported lifecycle contracts before exposing actions. Test cancellation, fresh proof, retained data and image framing. |
| Medium | **Provider consent has a manual return.** The configured YouTube callback returns JSON. The user must return to Platforms and refresh as documented in the [setup guide](../../README.md#connected-music-platforms). | Verify success, denial and expired consent return to a clear connection state. Do not expose credentials or imply recording ownership. |

## Intentional differences and remaining checks

- Account library, likes, followed artists, recap, security, privacy and sessions are embedded views. Notifications and alert preferences have separate routes. Studio creation uses `/account/studio/new`, while editing and submission share the release detail pattern. A missing one-to-one hash route alone is insufficient evidence of a missing feature.
- [Verification](../../apps/web/src/features/account/verification.tsx) exposes sample simulation and configured badge status. M04 applications and student evidence remain deferred. Sample analytics for new releases have no invented history.
- Staff editorial and chart proposals use private ID handoffs, support needs a case reference, and invitations start in Settings. Do not infer a missing staff queue from these contract choices.
- Reserve full keyboard, touch, contrast and overflow testing for 18.27. The expanded staff menu wraps substantially at phone widths. Check time to first task and focus order. Manifest, service worker and offline chart checks belong to 18.28. Run the entire workflow suite for 18.29.

## Corrected during this audit

Production Chrome reported React hydration error 418 on Charts and the sample
artist and song detail pages. The server formatted the weekly label as
“14–20 Dec 2026” and Chrome used “14 – 20 Dec 2026”. The shared
[sample formatter](../../apps/web/src/features/campuses/sample.ts) now uses
explicit UTC date parts. Regression tests cover month and year transitions.
The repeated browser inventory completed without the mismatch.

## Reproduce

From `apps/web` with dependencies and Chrome installed, run `npm test`,
`npm run build`, `node tests/completeness.mjs` and `node tests/browser.mjs`.
The audit run passed 54 unit tests and the production build. The public
browser suite exercised 320, 390 and 1280 pixels and the configured edition
fixture. The other feature-specific browser suites were outside this run.
