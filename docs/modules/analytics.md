# M13 · Private artist reports

19 December 2026 · Phase 14 staging implementation · [Policy](../analytics-moderation-admin-review.md)

Apply migrations through 023. Follow [backend setup](../backend.md) for M01
and database settings. Add capabilities to `CC_MODULES` on the appropriate
process. Defaults remain off.

| Switch under analytics.* | Effect |
| --- | --- |
| collect | API records qualified activity and certifies elapsed coverage every minute |
| reports, songs | GET /v1/me/analytics and GET /v1/me/songs/{id}/analytics respectively |
| audience, referrals | Capture and display institution or immediate view-source groups |
| releases | Overview includes up to five latest eligible releases with reports and songs enabled |
| export | POST /v1/me/analytics/exports, GET the job at /{job} and its /download child. Requires corresponding report permission |
| providers | GET /v1/me/songs/{id}/provider-stats requires integrations.analytics and integrations.youtube plus M06 consent |
| cleanup | Schedule the independent worker regularly, including during pauses |
| summaries | Reserved. No scheduled summary delivery in this phase |

Enable relevant profiles.artist, music.public, engagement and integration link
capabilities too. Use the same capture flags on every API replica. A restart
gap can invalidate a full day. Check `covered_through` and each bucket.
`generated_at` is the read time. Prevent shared caching, forward session cookies
and send X-CC-Request 1 on export creation. See [OpenAPI](../../contracts/openapi.yaml).

## Reading the response

Select `period=7d`, `28d` (default) or `12w`. Both windows appear in chronological
order in `series`. Dates are Lagos dates with exclusive ends. Weeks begin Monday.
Release comparisons use the first full 7 or 28 days after original publication.
Incomplete and expired releases have null metrics. The overview ranks the top
five songs by views with UUID tie-breaking. Official placements and award history
are lifetime context. Only the caller's allocation is shown.

Count distinct positive actor/item actions and reversals separately from closing
balances. Net followers equal closing minus opening. Adjustments reconcile net
with distinct changes. Growth uses opening followers. Returning supporters are
the intersection of both windows. Counts compare by absolute and percent change
when the baseline is positive. Rates compare by percentage points. A missing
comparison means one side was unavailable.

One account visiting a target repeatedly on one day generates one view.
A song viewer engaging through a like or save counts once toward engagement.
Destination opens are per song, person, provider and day. Openers are distinct
across providers. Optional `surface` on M07 views accepts search, explore,
profile, charts, institution, following, editorial and unknown. The first wins.
Institution and referral groups count distinct people per group and can overlap.
Follower groups assign one institution per person at each window end. Any
group below ten hides the partition. Null carries a reason or bucket status.

Exports accept an optional period and song_id. Only measured series qualify.
The limit is ten creations per account per rolling hour. Jobs expire after
24 hours. CSV rows use field paths, start, exclusive end and value. The same
redaction runs again on download. No fan IDs or external counters are exported.

## Checks and remaining scope

Use the disposable database workflow in [backend](../backend.md) and run
`go test -count=1 -run TestAnalytics ./internal/analytics ./tests/integration`.
Cases cover year boundaries, gaps, thresholds, disabled intake, repeated views,
unknown affiliation, secondary access, archival, cancellations, quota and expiry.

Staging replays committed facts on demand. No scheduled reconciliation SLA,
24-month materialized metric archive, anonymous traffic, exposure tracking,
click-through attribution, provisional ranking preview or summary delivery is
implemented here. The current partial day is excluded. Only YouTube has an
authorized statistics adapter. The [Phase 18 web views](../architecture/web.md)
provide first-party comparisons, exact tables and exports. Validate retention schedules, suppression across overlapping queries,
large-ledger performance and rolling deployments before real-user rollout.

[Decision](../decisions/014-analytics.md) · [ERD](../database/analytics.md) · [Architecture](../architecture/analytics.md)
