# CampusCharts proposed roadmap • 2 January 2027

Phases 20.9 through 20.13 passed the
[disposable catalogue rehearsal](testing/verified-catalogue.md). Live artwork
storage and chart publication still need evidence from normal use. Manual
links work independently of provider OAuth, which remains disabled.
Phases 20.14 through 20.18 extend the same rehearsal through account erasure.
See the [recovery drill](testing/phase-20-19.md) and [staging acceptance
record](testing/phase-20-20.md) for evidence and outstanding checks.
Existing functionality should be verified before adding new implementation.
Track frontend defects now with page, account role, device, expected result
and reproduction steps. During staging, fix only blockers, access failures,
privacy issues and data loss. Keep other UI work for Phase 21.

## Phase 20 • Finish staging integration

| Phase | Acceptance target |
|---|---|
| 20.9 | Reconcile the local image and founder fixes with the release candidate. Inventory API, web, worker, permissions and secrets by environment. Record evidence for actual R2 writes through normal usage. |
| 20.10 | Check streaming links, versions, ownership, preferred destinations and provider credentials. Record unavailable providers explicitly. |
| 20.11 | Verify follows, likes, saves, favourites, shares, outbound clicks, activity history, blocks and mutes across accounts. |
| 20.12 | Reconcile first-party activity with eligibility, ranking, staff review, scheduled publication, chart history and corrections. Exclude external metrics. |
| 20.13 | Confirm medals, badges, milestones, duplicate prevention and revocations. |
| 20.14 | Check catalogue indexing, filters, recommendations, trending, editorial picks and visibility after removal. |
| 20.15 | Confirm inbox events, unread counts, preferences, digests, mail delivery and retries. |
| 20.16 | Reconcile artist and audience analytics with source events, privacy rules and exports. |
| 20.17 | Exercise reports, moderation, appeals, rights disputes, staff roles, independent approvals and audit history. |
| 20.18 | Verify campus transfers, recovery, account deactivation, restoration, deletion and storage cleanup. |
| 20.19 | Rehearse worker recovery, backup restoration, deployment rollback, alerts and dependency failures. |
| 20.20 | Complete cross-role regression, endpoint coverage and staging sign-off. Document evidence, blockers, deferred items and known UI defects. |

Use disposable infrastructure for test data. For staging, record deployment
revisions, readiness, capabilities, redacted logs and authorized normal-use
evidence separately. Mark unobserved integrations as unverified. Require
explicit authorization before pushing or deploying local work.

## After staging

| Phase | Exit condition |
|---|---|
| 21 • Frontend repair | Reproduce and prioritize the defect list. Fix one issue at a time with a regression check. Cover public, fan, artist and staff journeys, then mobile, accessibility and loading or error states. |
| 21.1 • Public | Recover from obsolete chart filters and empty results. |
| 21.2 • Fan | Retry transient collection failures in place. |
| 21.3 • Artist | Separate profile links and song versions and recover the song list. |
| 22 • Release qualification | Verify browser compatibility, performance, security, privacy, abuse controls and recovery against the release candidate. |
| 23 • Closed beta | Collect structured feedback from a small campus cohort and resolve launch blockers. |
| 24 • Production readiness | Isolate production infrastructure, domains, mail, OAuth, storage, backups, monitoring and staff access. Retire staging-only founder access from production plans. |
| 25 • Launch | Roll out gradually with named owners, rollback criteria and incident coverage. |
| 26 • Operations | Review reliability, support requests, moderation, chart integrity, costs and adoption before expanding. |

M04 remains deferred pending a separate product decision.
