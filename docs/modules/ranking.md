# M08 private simulations

Apply migration 010 using the [backend setup](../backend.md). Configure the API with the identity session key, database and `ranking.preview,ranking.compute` in `CC_MODULES`. Preview alone mounts reads. Run the worker with `ranking.compute` once per queued job. Schedule `ranking.cleanup` separately to remove up to 100 simulations older than 90 days per invocation, including their request keys and events.

With a fresh staff session and the [mutation header](../../contracts/openapi.yaml), POST to `/v1/staff/ranking-runs`. Replace the example dates with a covered Lagos period and a past cutoff.

```json
{"request_id":"5a298595-1c2b-4cc5-8943-27822066fa35","cadence":"monthly","start":"2026-12-01","cutoff":"2026-12-18T16:00:00Z"}
```

A new request returns 202. Retry with the same key and window for 200. Omit cutoff for a finished period. Weekly starts Monday, monthly starts on day one and yearly starts January 1. The start is inclusive and the cutoff exclusive. A future cutoff or one before [coverage](../database/ranking.md) returns 409.

- GET `/v1/staff/ranking-runs/{id}?kind=song&offset=0`. Pages contain up to 50 rows. Filter by institution UUID or use `excluded=true`. Fewer than three eligible entries yields informational results. Positions stop at 100 nationwide and 50 per institution.
- GET `/v1/me/ranking-runs/{id}` returns only the caller's completed artist totals and a generalized eligibility reason. Keep responses private in Next.js.
- GET `/v1/staff/ranking-decisions?kind=event&subject=123` before posting a review to the same path without the query. Supply kind, subject, state, evidence and previous decision ID (zero initially). Independent staff must resolve stale writes by reading history again. Recompute under a new request ID after review.

## Checks

Use the disposable database procedure in the backend guide and run `go test -count=1 ./internal/ranking ./tests/integration` from apps/api. Compare the [worked examples](../ranking-publication.md), check identical checksums across post-cutoff changes, blocked missing approvals, retry after cancellation, single completion and owner isolation. Pause compute on both processes to retain read access. No official chart, award or automatic sanction is produced.
