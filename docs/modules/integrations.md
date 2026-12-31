# Phase 7 · Provider connections and track links

18 December 2026 · [Policy](../integrations-engagement.md) · [ERD](../database/integrations.md) · [Sequences](../architecture/integrations.md) · [Decisions](../decisions/007-integrations.md) · [OpenAPI](../../contracts/openapi.yaml)

## Deployment

Run the [migration procedure](../database/schema.md) through 008 before upgrading any process. Keep M01 sessions, M02 artist setup and M05 manual song entry configured. All features below are opt-in. Append selected names to each deployment's CC_MODULES.

| Switch under integrations. | Effect |
|---|---|
| profile_links | M02 artist streaming_links writes and public projection. Requires the matching provider and public privacy setting. Clearing the map remains possible. |
| song_links | Owner preview and claims, removal, destination preference, feedback. Public links and reports also require music.public. |
| ownership_review | Independent staff queue and decisions with fresh proof. |
| youtube, apple, spotify, soundcloud, audiomack | Individual URL families. Only youtube supports authorization. |
| account_connections | YouTube OAuth on server, maintenance on worker. Requires youtube. |
| imports | Private preview by video ID with an active connection. No automatic edits or publication. |
| analytics | Per-video opt-in and private read with account_connections. |
| sync | Worker polling with analytics, account_connections and youtube enabled. |
| manual_refresh | Owner refresh queue with analytics. At most once per hour per claim. |
| cleanup | Standalone worker for revocations, expired flows, abandoned previews and retention during pauses. |

A link-only deployment requires no provider secrets. Include integrations.cleanup on a dedicated maintenance worker for paused grants. While M01 sessions are enabled the owner can list and disconnect accounts and withdraw analytics consent even if new connections are paused. Keep the worker running until removal finishes. A credentialed server must never expose secrets in Next.js, logs, proxy URLs or analytics. Redact callback query strings at the reverse proxy.

## Manual workflow

1. Use HTTPS on the exact recognized hosts. YouTube watch and youtu.be IDs share one namespace with YouTube Music. Apple Music accepts storefront song URLs or album URLs with a track i parameter. Spotify requires a track ID. Audiomack accepts /artist/song/slug and SoundCloud /artist/track. Supply full URLs for opaque shorteners. Local parsing cannot prove availability or ownership.
2. POST to `/v1/me/songs/{id}/links/preview` with url. Review the local song title, version type, artist and canonical destination. Limit 60 previews per artist per rolling hour. Within 15 minutes POST claim_id and declaration true to `/v1/me/songs/{id}/links`. The artist affirms accurate attribution and permission. Supply version and private evidence when responding to a staff request.
3. A fresh independent staff member checks the recording, artist, song version, public availability, permission and any reports. Exclude Shorts, private, unlisted and unauthorized uploads. Check Topic and shared label uploads manually. Decide via `/v1/staff/links/{id}/decisions` using the claim version and a reason visible to its owner. Approval records attribution only. Duplicate assignments return 409. An artist can remove and submit a replacement link.
4. Fetch `/v1/songs/{id}/links?provider=spotify` to prefer a listener's service. Within that ordering prefer the artist's selection. Open only after a deliberate click. Public results depend on M05 publication. The API never starts playback or awards points.

## Conditional YouTube deployment

Access has not been approved or verified by this implementation. Before activation review the [YouTube developer policies](https://developers.google.com/youtube/terms/developer-policies), consent screen, branding, registered redirects, production quota, storage, privacy notices and deletion process. Use an isolated Google project per environment separate from login. Follow the [OAuth web flow](https://developers.google.com/identity/protocols/oauth2/web-server), [channel list](https://developers.google.com/youtube/v3/docs/channels/list) and [video list](https://developers.google.com/youtube/v3/docs/videos/list).

- Configure CC_PROVIDER_KEY as 32 independent random bytes encoded in base64. Use the same key for the server and cleanup worker. Keep the old key in CC_PROVIDER_PREVIOUS_KEY during rotation until old grants, revocations and flows have drained. Back up key material separately from PostgreSQL.
- Supply CC_YOUTUBE_CLIENT_ID, CC_YOUTUBE_CLIENT_SECRET and CC_YOUTUBE_CALLBACK on the server and sync worker. Register the exact HTTPS path /v1/connections/youtube/callback on the session origin. Use a fresh session, POST an empty JSON object or channel_id to /v1/me/connections/youtube and open authorization_url. The callback returns JSON. Choose a matching channel ID explicitly for multi-channel responses. Reconnect when expired. Up to three channels are allowed. Duplicate channel claims require human investigation.
- A preview requires the connection UUID, video ID and fresh proof. It returns only a suggestion. Confirm any chosen URL through the manual process. Analytics requires separate consent for an approved, published video. The worker checks that the authorized channel matches. No data is combined across videos or services.
- Run the worker regularly. It checks up to ten jobs per invocation. Videos published within 30 days use a 12-hour interval, older ones 48 hours. The worker can refresh access with a refresh token. Lost permission pauses observation. A successful check showing a removed or private video hides the destination for renewed review. Retry delays double from five minutes. Investigate six consecutive failures. Manual refresh queues work and never waits for the provider.
- Disconnect deletes local observations immediately. Credential revocation is retried independently. Monitor integrations.revocation for failed tasks. Escalate before six days, when cleanup purges remaining encrypted material. Grants and observations retire after 28 days without renewed authorization. Ensure worker health and alerting before deployment.

## Verification and limits

Run `go test -count=1 ./internal/integrations ./internal/config ./tests/integration` against a migrated disposable TEST_DATABASE_URL. Tests exercise the adapter with simulated HTTPS responses and the API with PostgreSQL, generated accounts and a stub provider.

SoundCloud and Audiomack remain link-only until access review. Spotify and Apple Music intentionally have no account access. Opaque short-link expansion, automatic availability polling for manual links, channel browsing, bulk import, account transfers, regional availability and external notifications remain future work. The current report contains the latest permitted video counts only. [M07](engagement.md) can record outbound intent separately. Embeds, uploads, distribution and ranking remain outside M06.

## Studio statistics

In Platforms, connect the YouTube channel that owns the video. If prompted,
verify the account and repeat the requested action. In the studio, open the
published song and select Check statistics under the confirmed YouTube
version. Enable statistics for the channel. The worker records observations
asynchronously. Check statistics reads the stored result. Refresh from
YouTube schedules a new observation at most once per hour per claim.
View provider report shows the song’s authorized observations together.

Remove statistics withdraws consent for one video. Disconnect in Platforms
removes access for the channel. Neither action unlinks approved public
destinations. See the [local verification guide](../testing/phase-19-23.md).
