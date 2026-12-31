# Phase 18.29 · Frontend completion review

22 December 2026 · Reviewed from `7337a0a` on `codex/phase-18-completion-review`

## Result

Phase 18 passed the local frontend regression gate. The final production
build and TypeScript checks succeeded, all 54 unit tests passed with none
skipped, and all 21 browser suites exited successfully on the same build.
All 12 standalone prototype scripts also passed. The connected account
timeline, recap, privacy and deletion panels passed additional automated
checks at 320, 768 and 1280 CSS pixels.

The rerun included two corrected test expectations. Preference toggles now
wait for the confirmed server state. Applying a crop produces JPEG, while
cancelling preserves the original PNG upload. No live rollout was tested.

## Scope

The review covers the Next.js frontend, the directly openable prototype
and their local regression suites. The web app exercises existing Go
contracts through local fixtures. No migration, backend change, live
provider access or production deployment is included.

The [original audit](phase-18-completeness.md) records 45 App Router
patterns. The web inventory covers 44 preview patterns, with the published
edition covered by a configured fixture. The static offline reader has a
separate suite. See the [accessible layout audit](phase-18-accessibility.md)
and [acceptance guide](phase-18.md).

## Audit disposition

| Finding | Implemented behavior and verification |
| --- | --- |
| Recovery and connected engagement | Verify email, phone with a second email challenge and a manual review that grants no access. Exercise the five supported library actions, reload and undo. |
| Collection return path | Open a favourite artist or a saved song on a subsequent page. Back to My library restores the collection and cursor during client navigation. A new tab or hard refresh starts a new visit. The cursor stays out of the URL. |
| Activity and recap | Open dated views and music link history separately from holdings. Exercise a Lagos date boundary, empty history, genre totals and a user-initiated recap PNG download. No automatic post or listening claim. |
| Private awards | Open My medals on a connected account. Render revocations, page through the timeline and allow active artist awards matching the owner to use one of three slots. Re-read after pin or removal. Configured public sharing remains subject to privacy policy. |
| Discovery | Load private suggestions and recent searches independently of public results. Test clearing searches and turning off collection and suggestions. Samples use campus picks and browser preferences. |
| Account lifecycle | Add an artist profile using the existing owner version, or cancel before submitting. Apply or cancel a local crop. Test explicit deletion, invalid proof, session loss and recovery through the separate restoration endpoint. A 403 only prompts a conditional offer. |
| Provider consent | Open consent in a separate tab. Returning focus checks grants again. A denied or expired authorization cannot become a connection merely by returning. Retain the manual refresh option and the existing provider callback. |

## Repeat the checks

Use the [web workflow](../../.github/workflows/web.yml) as the list of
executable suites. From `apps/web` install locked dependencies with
`npm ci`, run `npm test` and `npm run build`, then run the listed Node
commands against that build with Chrome installed. Avoid rebuilding
while those servers are running.

| Area | Browser suites under apps/web/tests |
| --- | --- |
| Public and offline access | browser (includes connected), offline |
| Account and artist | onboarding (includes lifecycle), studio, analytics, notifications, verification, platforms, song-links |
| Trust and operations | moderation, staff, administration, operations |
| Publication and review | publication, ranking, awards, submissions, claim-review, editorial, support |
| Navigation and accessibility | completeness (shares the accessibility helper with browser and offline) |

From the repository root run `node tests/smoke.cjs`. Run the other
`tests/*.cjs` files with Node and the web installation of playwright-core
on NODE_PATH. These use local HTML. They do not exercise Next.js routes.

## Release checks outside the frontend suite

- Verify email and phone delivery, OAuth callbacks, HTTPS cookies, role
  separation and permission switches against disposable integrated services.
  The tests use fixture responses, including the deletion grace period,
  award authorization and the recap image.
- Verify installation, upgrades, safe areas, zoom, keyboard order and
  screen readers on target devices. The automated checks sample rendered
  states and do not certify accessibility or browser compatibility.
- Sample recaps still describe browser holdings. Historical events and
  owner award operations require connected services. Student verification
  applications remain deferred under M04. Ranking, erasure and retention
  rules continue to belong to Go.
