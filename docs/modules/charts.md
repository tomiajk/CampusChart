# M09 · Chart publication and archive

## Setup

Apply migrations through 012 using the [backend guide](../backend.md). The server needs PostgreSQL for reads. Set `charts.current` to expose latest editions and `charts.history` for archives. Include `charts.publish,ranking.compute` and the M01 session key only on a server handling approvals. Staff need a fresh session, an active account and the mutation header. No publisher worker is required. The switches default to off.

## From simulation to edition

1. Complete a [private simulation](ranking.md). An independent staff member posts its UUID as `simulation` to `/v1/staff/chart-activations`. The database timestamps the approval. Only periods starting at or after that instant can use the version. This is a prospective decision with no backdating endpoint.
2. After [Lagos close and the ingestion allowance](../ranking-publication.md), POST to `/v1/staff/editions`. The example assumes activation before the opening instant. Omit institution for nationwide scope.

```json
{"kind":"artist","cadence":"weekly","start":"2027-01-04"}
```

3. Send the proposal ID to a different staff reviewer. GET `/v1/staff/editions/{id}` and verify the series, period and ordered candidates. POST the returned `checksum` in a JSON object to `/v1/staff/editions/{id}/publish`. A 201 receipt gives the permanent edition ID and revision. Retrying returns 200. On 409 investigate the period, rule activation, approval, data coverage, support threshold, integrity holds and changed evidence. Never bypass a hold by editing scores.
4. For a correction include the latest revision UUID as `previous` and a short **public** `reason` in step 2. Keep private evidence out of that notice. Review and publish the replacement proposal. The original URL stays valid. [Delivery v1](../architecture/charts.md) requests downstream award reconciliation.

## Reading charts

- GET `/v1/charts` for latest summaries. A delayed flag marks a series overdue for its next edition. GET `/v1/charts/{id}/editions` with the series ID for newest first. Both support `offset` and return up to 50 summaries.
- GET `/v1/editions/{id}` with the permanent edition ID. Only official placements count. Divide integer units by 60 for display. Positive position change means a climb. Score changes are separate. A null previous rank has no numeric delta. Last appearance means the previous charted edition. Debut is the earliest recorded placement.
- A gap yields unknown movement and resets the streak. A known absence followed by an appearance is a return if previously charted. Exits are separate. For Next.js, revalidate public results and keep staff requests private.

## Acceptance

Use only disposable PostgreSQL with database creation privileges. From apps/api run `go test -count=1 -run TestChart ./internal/charts ./tests/integration`. Fixtures create and remove isolated databases so historical activation dates cannot contaminate other tests. Check approval independence, concurrent retries, rollback on event failure, revision continuity, reconciliation delivery, archive availability, missing periods and date-bounded peaks.

The workflow is staff initiated. Period scheduling, private progress estimates, appeals, notification delivery and actual award changes are separate work. A hard erasure advancing M08 coverage can prevent a fresh historical computation. Keep the existing edition available for investigation.
