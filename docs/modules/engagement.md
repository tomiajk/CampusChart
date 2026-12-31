# Phase 8 · Fan engagement and personal library

18 December 2026 · [Policy](../integrations-engagement.md) · [Database](../database/engagement.md) · [Diagrams](../architecture/engagement.md) · [Decision](../decisions/008-engagement.md) · [OpenAPI](../../contracts/openapi.yaml)

## Deployment

Apply all migrations through 009 using the [database procedure](../database/schema.md). Configure DATABASE_URL, the M01 identity key and the existing session routes. Both fans and artists use the account ID from the session. Include the target capability for new actions. Pausing a relationship switch hides its writes and preserves the underlying collection.

| CC_MODULES under engagement. | Behavior |
|---|---|
| artist_follows, artist_likes, favourites, blocks, mutes | Artist relationships require profiles.artist. Caps are 5000 follows and 1000 favourites. |
| institution_follows | Up to 50 institutions with institutions.directory. |
| genre_follows, song_likes, saves | Requires music.public. Up to 30 genres and 10000 saves. Likes have no collection cap. |
| shares | Guest metadata, public PNGs and signed-in share intent for public songs, artists and institutions. Respect artist sharing settings. |
| outbound_clicks | Signed-in open tracking requires music.public, integrations.song_links and an enabled provider. Pass the approved link UUID. |
| views, history | Record views and keep personal history separately. Search recording requires history. |
| recommendations | With music.public, return recent non-explicit release UUIDs from followed artists, genres and campuses, excluding muted and blocked artists. |
| recap | Private Lagos-year summaries and owner-only PNG downloads. |
| cleanup | Worker only. Schedule repeatedly to remove expired personal history. |

Run `go run ./cmd/server` and `go run ./cmd/worker` with separate allowlists. No new external credentials are required. Public cards use existing approved derivatives when profiles.media or music.artwork is enabled. Text-only cards remain available without storage.

## Client walkthrough

1. PUT `/v1/me/library/follow/artist/{id}` with the access cookie and `X-CC-Request: 1`. Repeat from another device. Expect 204 both times and a single addition event. DELETE the same path to undo. Actions are independent. Track changes with PUT and DELETE instead of a toggle endpoint.
2. GET `/v1/me/library` returns up to 50 items. Pass next_cursor as cursor until empty. Keep filters and sort unchanged. Search q covers name, artist and genre. The genre filter accepts the name. Artist and institution filters accept UUIDs. Use availability=unavailable to remove archived items. To remove several items atomically POST confirm true and up to 30 action/type/id objects to `/v1/me/library/remove`.
3. GET or PATCH `/v1/me/preferences`. Each omitted preference keeps its value. Alerts are preferences for M12. Muting suppresses recommendations. Blocking removes both follows and keeps likes private. Report an artist through the existing M02 reports endpoint.
4. POST `/v1/me/activity` with the action and appropriate IDs. Never delay listening for this call. For a search pass query text. Read or clear `/v1/me/history/{action}` for view, outbound or search. Append the history ID to delete one item. Pausing stops new personal entries. Clearing the personal log does not reset independent daily keys, relationships, quotas or annual counts.
5. GET `/v1/me/recaps/{year}` for 2026 through the current Lagos year. The response uses current display labels when still available. Names and contact information are excluded from the PNG. Download `/v1/me/recaps/{year}/card` or `/v1/share/{type}/{id}/card`. Choose night or paper via style. Format supports portrait (1080×1350), square (1080×1080), story (1080×1920) and wide (1200×630).
6. GET `/v1/engagement/{type}/{id}` for public aggregates. A hidden follower count is omitted. No endpoint lists another person's activity.

## Verification and remaining work

Use a disposable migrated TEST_DATABASE_URL and run `go test -count=1 ./internal/engagement ./tests/integration`. Verify cross-device writes, Lagos rollover, provider deduplication, suspension, relationship restoration, paused preferences, expired history, mute and block filtering, privacy, PNG sizes and quota rollback.

No ranking computation, permanent fraud adjudication, award issuance, notification delivery or playlist features run here. M08 must recheck eligibility and cutoff state. M10 owns early support, streaks and earned milestones. Chart, position and medal share cards need their published resources. Native sharing, social-network buttons, sign-in return navigation and PWA caching await the Next.js client. Provider-independent playback and guest browsing require no engagement request.

## Public sharing

Route browser requests for `/@name` to Next.js. Its server resolves the
name against the internal API origin and returns a temporary redirect.
Keep `/v1/` traffic on the API. Do not cache handle redirects or cards
across privacy changes.

Copy share link requests a current destination and accepts only the exact
same-site path for the displayed entity. Artists, songs and institutions
open under `/artists/`, `/songs/` and `/campuses/` respectively.
A clipboard failure displays the validated address for manual copying.
The Share card controls request a new PNG for the selected format and style.
Public counts refresh after follow and like changes. Missing counts stay
hidden. See [Phase 19.24 verification](../testing/phase-19-24.md).

## Managing personal records

My activity offers per-entry removal and category clearing. Explore uses
the history ID for individual search removal. Two identical queries can have
different IDs. Restore hidden suggestions removes discovery dismissals and
leaves personalization settings unchanged.

In My library, open a collection and choose Select items. Selections apply
to the current page and reset when switching collections. Confirm up to 30
items per request. The server applies the selection in one transaction.
See [Phase 19.25 checks](../testing/phase-19-25.md).
