# Phase 6 · Music catalogue and release review

18 December 2026 · [Requirements](../campus-catalogue.md) · [Decision](../decisions/006-music.md) · [ERD](../database/music.md) · [Workflows](../architecture/music.md) · [OpenAPI](../../contracts/openapi.yaml)

## Deployment

Apply migrations through 006 as described in the [database guide](../database/schema.md). Configure DATABASE_URL for enabled processes. M05 is opt-in. Use the [identity setup](identity.md) and [artist setup](profiles-membership.md) before trying private routes. Private music routes require CC_IDENTITY_KEY. Configure the same private R2 bucket credentials as profile media for music.artwork. Separate the server and worker allowlists.

| CC_MODULES entry | Server | Worker |
|---|---|---|
| music.public | Song detail, title search, campus filter and vocabulary | None |
| music.drafts | Owner library, draft writes, invitations, archive and restore | None |
| music.submissions | Submit and withdraw | None |
| music.review | Fresh staff queue, preview with artwork enabled, decisions | None |
| music.scheduling | Schedule on approval and cancel | Publish due approved songs in batches of 50 |
| music.artwork | Upload with drafts, read with public or review | Reclaim abandoned uploads in batches of ten |
| music.cleanup | None | Warn and expire up to 100 never-submitted drafts |

Add enabled names to the existing comma-separated CC_MODULES. Run `go run ./cmd/server` and invoke `go run ./cmd/worker` periodically in a separate environment. Scheduling needs the switch on both deployments. Pausing the worker delays publication. Review and scheduling are independent of submission intake. Leave artwork reads enabled for moderation and display. Configure the bucket privately and allow PUT, GET and DELETE under music/. Test realistic R2 latency against server deadlines before launch.

## Manual acceptance walkthrough

1. Read `GET /v1/music/terms` and select integer genre and language IDs. Every private mutation includes the access cookie and `X-CC-Request: 1`. Use canonical lowercase UUIDs.
2. Start `POST /v1/me/songs` with a client-generated request_id UUID. Repeat the same request to recover the draft. Save via PATCH with version and a complete replacement metadata object. Omitted optional fields are cleared. Refetch after a 409.
3. Upload raw artwork bytes to `POST /v1/me/artwork` and attach the returned ID as artwork_id. Provide square JPEG, PNG or static WebP between 1000 and 4096 pixels per side, ideally 3000. The maximum is 10 MiB. Only 64, 128, 256, 512 and 1024 pixel JPEGs are served.
4. The owner is the first primary artist. Add ordered registered UUIDs or text-only credits. Each registered collaborator answers through `/v1/me/music-invitations/{id}` with the song ID, current version and accept boolean. New snapshots need fresh consent. Reload after each response.
5. Submit the current version with declaration `v1` after affirming authority, accuracy, artwork rights, credit attribution, link permissions and policy compliance. No provider or student evidence is needed. Limits use the Lagos calendar day. All submissions including resubmissions count.
6. A different staff member with fresh proof inspects the submission, preview and duplicate hints. Request changes or reject with a reason. For approval require ready artwork and active registered credits. Omit publish_at for immediate publication or supply an RFC 3339 future instant within 180 days, using +01:00 for Lagos. A music release date is historical metadata and does not schedule publication.
7. Verify `GET /v1/songs` and `GET /v1/songs/{id}` return only approved data. Search defaults to excluding explicit songs. Direct reads return the explicit label. Archive and restore using the same song UUID. No points are created.

## Verification and remaining scope

From apps/api with a migrated disposable TEST_DATABASE_URL run `go test -count=1 ./internal/music ./tests/integration`. The integration tests use an in-memory object store and generated accounts. Real R2, CDN routing and production permissions need separate verification.

The server supports manual single-song workflows. Editing a description currently uses review. Genre and language administration is via database operations. Version types and related_song_id describe a recording, with one public revision per song. [M06](integrations.md) adds independently reviewed listening destinations and optional YouTube suggestions. Collection editing, delegated submissions, genre suggestion UI/API, automated duplicate consolidation, explicit age policy, appeals, disputes, scoped roles, external notifications and ranking are outside these routes. See the [broader policy](../campus-catalogue.md) before extending them.

## Studio collaboration

Copy the collaborator UUID from their public artist URL. Choose Primary or
Featured in Registered collaborators and add the artist before saving.
The owner counts toward the five primary slots. The ten featured slots
include registered and text credits. Removing a collaborator takes effect
when the owner saves the revision.

Open Credit invitations in the invited artist’s studio. Check the song,
role, inviting profile and deadline. Accept or decline within 14 days.
The decision changes the song version. Reload the owner's release before
submission. Edit the list after a refusal or expiry. A saved revision
requires all remaining registered collaborators to respond again.
See the [end-to-end checks](../testing/phase-19-22.md).
