# Provider integrations and fan engagement

17 December 2026 · Revision 27 · Provisionally adopted for staging.
The defaults below describe intended deployments. They do not enable code or
grant provider permissions. Apply the explicit module allowlist and recheck
provider terms, quotas, branding, permitted uses and retention before activation.

## M06 · Provider integrations

### 6.1–6.5 · Access and accounts

Public profile links, account authorization, recording links and analytics
authorization are independent. All are free and optional. Neither student
verification nor a connected account is required to paste links. Artists
confirm imported suggestions before use. Imports never publish automatically.
Keep provider data out of scoring, eligibility, ties, awards and chart jobs.

| Provider | Launch links | Conditional capabilities |
|---|---|---|
| YouTube and YouTube Music | Yes | Google authorization, channel selection and permitted per-video statistics |
| Audiomack | Yes | OAuth 1.0a, imports and permitted metrics after approval |
| SoundCloud | Yes | OAuth 2.1 with PKCE, imports and permitted metrics after access review |
| Spotify and Apple Music | Yes | Link only in MVP |
| Boomplay, Deezer, TIDAL, Bandcamp, Amazon Music | Future | Research individually |

Allow up to three authorized accounts per artist per provider and one public
profile link per provider. Artist selects a primary account. Manually review
shared label accounts and duplicate claims. Require authorization for others'
accounts and restrict transfers to authorized administrators. Keep permitted
connection history, refresh tokens where supported and allow reconnection.

Track not connected, connecting, connected, limited access, expired, permission
denied, revoked, disconnected, suspended, temporarily unavailable and coming soon
independently per provider.

### 6.6–6.9 · Recording links and ownership

Paste a URL or import from a connected account. Validate, preview, confirm and
review before display. Allow multiple recordings per service on one song and
an artist-selected preferred destination. A provider recording ID maps to one
canonical song. Validate edits, allow removal and broken-link reports, show
regional availability where known and hide private or unpublished recordings.

Allow HTTPS on recognized hosts only. Check resource type and ID, remove tracking
parameters, normalize URLs and resolve only safe official short links. Reject
playlists, artist pages as songs, arbitrary shorteners and suspicious redirects.
Never fetch arbitrary submitted URLs.

Authorized account control supports attribution. Require an artist declaration.
ISRC, metadata and distributor documents support review. Manually review pasted
links, label recordings, Topic uploads and disputes. Attribution approval does
not determine legal ownership. Track unconfirmed, pending review, confirmed,
additional evidence required, disputed, rejected and revoked claims.

Support official and personal artist channels, reviewed label channels, audio,
official videos, lyric videos and visualizers. Exclude Shorts and unlisted
recordings initially. Require authorization for fan uploads. Mark removed or
private videos unavailable and show hidden likes or disabled comments as unavailable.

### 6.10–6.14 · Analytics, synchronization and security

Use private, source-labelled reports with timestamps for authorized artists.
Keep each provider and YouTube video separate. Where permitted, show YouTube
views, visible likes and comments, Audiomack and SoundCloud plays, likes,
comments and reposts, and provider follower counts. No cross-provider totals.
Default CSV exports to first-party data. Retain history only where allowed.

Store measured zero as zero. Otherwise distinguish hidden, unsupported,
permission required, temporarily unavailable, rate limited, stale and removed.
Retain last successful update separately from latest attempt.

| Job | Provisional interval |
|---|---|
| Account data | 24 hours |
| Active recording statistics | 12 hours |
| Older recording statistics | 48 hours |
| Public link availability | 72 hours |
| Manual refresh | Once per hour |

Prefer recent activity, skip redundant work and use Go workers instead of
public page requests. Apply progressive retry with up to five retries before
deferral or investigation. Provider restrictions take precedence. Pause on
expiry. Disconnect stops sync, cancels imports and revokes credentials where
supported. Preserve independently permissible public links and artist-confirmed
metadata. Apply provider deletion rules to observations. Retain CampusCharts
songs, engagement, history and awards.

Never request provider passwords. Keep grants encrypted and backend-only.
Validate callbacks, reject replay, use PKCE where supported and request minimal
scopes. Separate staging and production credentials, support rotation, redact
secrets from logs and admin views and audit connection events.

### 6.15–6.19 · Listening, storage and switches

Prefer a listener's chosen provider when available, then offer the artist's
preferred link and alternatives. Require user action. No autoplay, automatic
redirects or downloads. Embeds require permission. Record outbound clicks only.
Notify artists of connections, authorization issues, expiry, revocation, imports,
review decisions, evidence requests, broken or removed links, ownership disputes
and suspicious access. Respect preferences except for mandatory security alerts.

PostgreSQL owns provider capabilities, accounts, encrypted credential references,
permissions, profile links, recordings, song mappings, reviews, claims, imports,
permitted observations, sync jobs, failures and audit history. Isolate provider
adapters behind capability-specific interfaces for credentials, imports, links,
ownership, analytics and synchronization. Keep observations outside ranking tables.

Under `integrations.*` enable profile_links, song_links and ownership_review.
Enable youtube, audiomack, soundcloud, spotify and apple for links only by default.
Gate account_connections, imports, analytics, sync and manual_refresh by access.
Control authorization, imports, analytics and playback per adapter. Disable
embeds and future providers initially.

## M07 · Fan engagement and library

### 7.1–7.6 · Access and collections

Guests may browse, search, share public content and open listening links.
Return guests to their intended destination after signing in. Fans and artists
share all signed-in fan features. Keep following, artist/song likes, saves and
favourites independent. One active relationship per actor, action and target.
No following fans, self-follows, self-likes, dislikes or emoji reactions in MVP.
No follow approval. Allow instant removal and re-following. Following enables
optional release and achievement alerts. Aggregate likes may be public.
Hide individual liker and follower identities. Artist controls follower count.

| Collection | Maximum |
|---|---:|
| Followed artists | 5,000 |
| Followed institutions | 50 |
| Followed genres | 30 |
| Saved songs | 10,000 |
| Favourite artists | 1,000 |
| Liked artists and songs | No fixed lifetime cap |

Synchronize private collections across devices. Store addition times. Support
search, confirmed bulk removal, sorting by date, name, artist or genre, and
filters for institution, genre, artist and availability. Future PWA may cache
metadata only. Show 50 recent views, 50 recent music opens and five searches.
Keep detailed view history for 90 days. Support pause, clear and individual
removal. Record artist/song views, chosen provider and outbound opens subject
to settings. Institution views optional. Never claim plays, duration, completion
or access to external playback history.

### 7.7–7.11 · Sharing and social controls

Share public artists subject to settings, songs, institutions, charts, positions
and public medals. Only owners share their own recaps and achievements.
Exclude private libraries and personal data. Offer copy link, native sharing,
WhatsApp, X, Facebook and downloadable Instagram-ready cards. QR codes later.
Capture share intent only. Cards use branding, relevant public artwork, name,
position, institution, period, achievement and URL. Sizes in pixels are 1080×1080,
1080×1350, 1080×1920 and 1200×630 for link previews.

Future playlists default private with optional public sharing, custom artwork,
ordering, up to 50 lists per user, 500 songs per list, 100-character titles
and 500-character descriptions. Collaboration and playlist follows come later.
No guarantee of continuous cross-provider playback. Defer comments, replies,
messages, announcements, mentions, groups, polls and Q&A.

Mute suppresses recommendations and ordinary alerts. Block suppresses direct
interaction and personalized discovery, removes the follow and preserves likes
privately unless removed. Never notify the blocked account. Keep block lists
private and allow reporting. Unblocking permits future interactions. Unmuting
restores recommendation eligibility. Neither changes published chart positions.

### 7.12–7.15 · Milestones, recaps and counting

M10 owns awards and final abuse checks. One-time goals include First Step
(join), Collector (3 distinct saves), Talent Scout (2 favourite artists),
Campus Explorer (artists followed across 3 institutions), Music Fan (5 distinct
song likes), Superfan (25 follows), Music Collector (100 saves), Campus
Traveller (10 institutions) and Genre Explorer (10 genres). Early Supporter can
repeat per artist supported before first placement, Annual Music Fan per year
and Consistent Supporter per qualifying period. Final qualification rules belong
to M10. Preserve earned occurrences after ordinary removal. Owners control
visibility. Awards never generate points.

Use Africa/Lagos calendar years. Count first positive action per actor, action,
target and year for recaps. Offer private year-to-date and completed recaps,
optional card downloads and sharing. Retain until deletion or retention limit.
Include favourite institution, most engaged artist/song, explored genres and institutions,
distinct artists supported, saves, likes, follows, awards and early support.
Exclude detailed logs, invented listening statistics and external metrics.

Store unique daily candidates per signed-in actor and target for profile views,
song views, share intent and outbound clicks. Deduplicate clicks across providers
by song. Count no extra competitive activity from refreshes or repeated toggling.
Exclude guest, automated, self and confirmed contributor activity on own work
from competition. Guest analytics are aggregate only. Undo changes current
state without revising published results. M08 decides which first-party actions
qualify, weights and undo treatment before publication.

### 7.16–7.20 · Abuse, privacy and availability

Screen rapid toggles, automation, account abuse and coordinated manipulation.
Exclude confirmed fraud. Shared IP alone never establishes abuse. Require staff
decisions for permanent penalties and support appeals.

| Action | Configurable staging limit |
|---|---|
| Follow/unfollow, favourites, outbound tracking | 30 per minute each |
| Likes and saves including removal | 60 per minute each |
| Share tracking | 20 per minute |
| Reports | 10 per hour |
| Playlist creation when enabled | 10 per hour |

Throttled analytics never block listening. Fan profiles, activity, follows,
likes, favourites, saves and recap sharing default private. Enable personalized
recommendations, search history, recent views and opens, release, artist
achievement and institution chart alerts by default. Allow preference changes.
Separate personal history from required security and fraud records.

Archived tracks remain unavailable in libraries until restored. Suppress
interactions on suspended music. Keep inactive artist follows through fan-only
conversion and restore eligible relationships on reactivation. Remove active
relationships on deletion. Keep historic institution references. Missing links
preserve the song. Offer alternatives without unrelated redirects.

### 7.21–7.23 · Storage and switches

Use PostgreSQL for relationships, events, daily uniqueness, views, outbound
clicks, shares, private history, preferences, blocks, mutes, recaps and future
playlist items. Use database uniqueness, idempotency, transactional outbox,
cursor pagination, reconciled counters and Go jobs for aggregates, recaps and
cleanup. Introduce partitioning and Redis caching or throttling when needed.
Rebuild counters from authoritative records.

Under `engagement.*` enable artist_follows, institution_follows, genre_follows,
artist_likes, song_likes, saves, favourites, shares, views, outbound_clicks,
history, recap, achievements, blocks, mutes, recommendations and fraud_detection.
Disable playlists, comments, messages and polls. Pausing preserves relationships
and history. Resuming must not duplicate events.

## Future proposal · Music distribution

Explore letting artists upload a master recording and release metadata once,
then choose external destinations for delivery through authorized partners or
approved provider integrations. Keep master upload and outbound distribution
independently switchable and off for the MVP. Existing listening links and
read-only account grants never authorize publishing. Before implementation
review delivery agreements, rights and territories, release validation,
royalties, takedowns, destination-specific status, retries and duplicate
prevention. No destination or distribution partnership is assumed.
