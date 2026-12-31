# M12 staging guide

Apply migrations through 019 with the [backend procedure](../backend.md). See [revision 30](../discovery-notifications-review.md) for policy and [OpenAPI](../../contracts/openapi.yaml) for request shapes. Use separate worker invocations for independent deadlines.

| CC_MODULES setting | Effect |
|---|---|
| notifications.inbox | Private lists, counts, count events, read/archive controls and typed opening. Requires M01 key and database. |
| notifications.preferences | Versioned preferences even with inbox disabled. |
| notifications.delivery | Resolve welcome and profile updates plus enabled source categories. Up to 250 recipients per invocation. |
| notifications.charts, notifications.awards | Official editions, affected corrections, earned or changed awards and eligible followed milestones. |
| notifications.releases, notifications.collaborations | Publication and submission lifecycle, followed releases, invitations and credit responses. |
| notifications.integrations, notifications.reminders | Selected link and connection actions and existing draft expiry warnings. |
| notifications.grouping, notifications.digests | Ordinary group keys and ten-minute mail window, optional 18:00 local daily or Monday digests. |
| notifications.email | Send up to 25 optional jobs per invocation. Configure an isolated HTTPS CC_NOTIFICATION_SINK_URL and CC_NOTIFICATION_SINK_TOKEN. |
| notifications.cleanup | Remove expired inbox rows and diagnostics independently of optional delivery. |
| identity.delivery | Keep the separate M01 gateway running for mandatory security and requested codes. |

Use a staging sink only. The optional gateway receives target, notification_v1 and the authenticated relative path /me/notifications. It must deduplicate Idempotency-Key across retries and bundles. Return 2xx on acceptance and optionally X-Message-ID. Transient delays are 1, 5, 15, 60 and 240 minutes, respecting numeric Retry-After. Permanent errors and exhausted leases stay failed for review. The worker never logs message bodies.

## API walkthrough

1. GET `/v1/me/notifications?role=fan`. Use artist only for active artist accounts. Fetch account separately for shared notices. Keep responses private. Use next_cursor for older pages, 20 by default and 50 maximum.
2. POST `/v1/me/notifications/read-all` with `{"role":"fan","through":"42"}` using the returned cutoff. Opening an item requires POST to its /open path with role in the query. Handle unavailable targets by returning to the inbox.
3. Use GET `/v1/me/notifications/events?role=fan` for count snapshots or poll /unread-count. Clients group by group_key and render local dates. Do not merge unrelated account and role counts.
4. GET `/v1/me/notification-preferences` before editing. PATCH with the observed version, for example `{"version":0,"inbox":{"fan.releases":false},"timezone":"Africa/Lagos"}`. Reload after 409. Quiet hours default to 22–07 local time. Use equal hours to disable. Resume ends a pause and reset restores defaults. M07 opt-outs continue to veto the corresponding topics.

## Verification and limits

Run `go test -count=1 -run 'TestNotice|TestChartPublication' ./internal/notifications ./tests/integration` with disposable PostgreSQL and CREATEDB. Cover opt-out replay, cross-device state, corrections, late follows, disabled inbox security, retention, quiet hours and retries against a local fake sink.

Implemented flows use committed M01, M02, M05, M06, M09 and M10 records. Annual recap scheduling, additional transfer and moderation decisions, deletion reminders, bulk campaigns, advanced rank narratives and future verification sources remain outside this increment. Provider bounce and complaint intake, external reconciliation, operator dashboards and load targets are unverified. Push and marketing remain off. See the [ERD](../database/notifications.md), [workflow](../architecture/notifications.md) and [decision](../decisions/013-notifications.md).
