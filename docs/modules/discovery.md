# Phase 12 · Discovery guide

Apply migration 015 using the [backend guide](../backend.md). Configure CC_MODULES per process. Public browsing needs PostgreSQL. Personal and editorial operations also require the M01 session configuration and the mutation header for writes. See the [contract](../../contracts/openapi.yaml) for request bodies.

| discovery switch suffix | Behavior |
|---|---|
| search, suggestions | GET /v1/search and /v1/search/suggestions. Explicit search accepts one character, suggestions require two and return at most eight. Debounce suggestions by 250 ms in the client. |
| filters | Permit repeated institution UUID, genre and language IDs and period selection in search. Clean-only filtering remains available independently. |
| institutions, genres | GET /v1/institutions/{id}/highlights and /v1/genres/{id}. Current directory, official series where applicable and self-declared affiliation. |
| releases, emerging, rising | Enable Explore sections. Rising uses consecutive national weeks. A debut or return has no numeric gain. |
| history | GET, POST and DELETE /v1/me/searches plus DELETE /v1/me/searches/{id}. Uses M07 preferences and retention. |
| recommendations, following | GET /v1/me/discovery and /v1/me/following. Dismiss an artist through POST /v1/me/dismissals, delete one by ID or delete all to reset. |
| trends | POST /v1/me/search-selections with kind and id only. Rolling distinct-account thresholds of 20 nationally and 10 locally. No counts are disclosed. |
| editorial | Fresh staff propose and preview /v1/staff/discovery-picks. A second staff member approves /{id}/approve. Expired or hidden items disappear. |
| cleanup | Worker removes up to 5,000 expired selections and 5,000 expired dismissals per pass. Run M07 history cleanup too. |

GET /v1/explore returns available sections with at most ten cards each. Use a series or edition ID to open the complete M09 chart. Explicit navigation takes precedence. An example search is `/v1/search?q=echo&type=song&genre=1&genre=2&clean=true`. Combine values within a filter with OR and different filters with AND. Keep the same query and filters when adding next_cursor as cursor. Default page size is 20, maximum 50.

The [adopted policy](../discovery-notifications-review.md) defines scoring. Private artist suggestions use clean music, genre affinity, selected institution, collaboration, recent release and emerging status. Turning recommendations off removes individual scoring signals. Dismissals and safety exclusions still apply.

Run `go test -count=1 -run TestDiscovery ./internal/discovery ./tests/integration` against disposable PostgreSQL with CREATEDB. Tests cover current visibility after archive, normalization, filters, history, editorial independence, trend thresholds, release windows and a rise from 32 to 9 followed by a gap.

Staging limits include live aggregation, no shared cache, no institution logos in the highlights response and no front-end work. The performance targets and aggregate telemetry still need load testing. See [ERD](../database/discovery.md), [architecture](../architecture/discovery.md) and [decision](../decisions/012-discovery.md).
