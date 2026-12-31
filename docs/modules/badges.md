# M10 · Staging guide

Apply migrations through 014 using the [backend guide](../backend.md). Use the [revision 29 catalogue](../badges-proposal.md) for definitions and thresholds. Configure CC_MODULES separately on server and worker.

| Switch | Effect |
|---|---|
| badges.catalogue | Public GET /v1/badges lists 70 definitions, including disabled rules. |
| badges.collections | Session-protected owner history, lifetime progress, three artist pins and public visibility-filtered artist and song timelines. |
| badges.review | Fresh staff decisions independent of public collection availability. |
| badges.awards | Legacy batch and M09 podium awards plus artist Breakthrough and Chart Regular. |
| badges.milestones | With badges.awards, adds expanded chart rules including combined wins, streaks and totals. |
| badges.releases | Approved canonical release and collaboration rules 49–53. |
| badges.fan | Personal rules 59–70 from verified account and first-party activity. |

Run `go run ./cmd/worker` on a schedule. New eligibility is dated from migration 013. Pause individual definitions with the database pause flag for replay. A pause excludes a rule from reconciliation. Prior eligible facts can still inform cumulative totals. M09 simulations never enter the worker.

GET `/v1/me/badges` includes account, artist and owned song history. Public `/v1/artists/{id}/badges` and `/v1/songs/{id}/badges` show active awards only. Read up to 50 occurrences per page with offset, year, cadence and institution filters. Each item carries group totals within the filter. Keep all responses uncached. GET `/v1/me/badges/progress` reports observed lifetime milestones after a fan worker pass.

PUT `/v1/me/badges/pins/{slot}` with a string award_id, or an empty string to clear. Staff POST a reason to `/v1/staff/awards/{id}/revoke`. A different reviewer can request `/reconsider` for a nonlegacy manual hold. Restoration requires the next qualifying replay. Resolve placement changes through M09.

Run `go test -count=1 ./internal/badges ./tests/integration` with disposable PostgreSQL and CREATEDB privileges. Verify three wins, corrected bronze, later restoration, 16-week replay, private favourites, repeat saves, pin removal and erasure. See the [ERD](../database/badges.md), [sequence](../architecture/badges.md) and [design decision](../decisions/011-award-replay.md).

Pending work includes external notification delivery, sharing and authenticity pages, rarity, complete progress projections, pending and under-review case handling and the appeals workflow. Use manual review for exceptional evidence gaps. Benchmark replay and review retention before launch.
