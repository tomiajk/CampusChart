# M02 and M03 · Profiles and membership

18 December 2026 · [API](../../contracts/openapi.yaml) · [ERD](../database/profiles-membership.md) ·
[Workflows](../architecture/profiles-membership.md) · [Decisions](../decisions/005-profiles-membership.md)

## Deployment

Apply migrations through 009 using the [deployment command](../database/schema.md).
PostgreSQL 17 needs btree_gist. Use separate database roles for migrations,
runtime, tests and erasure. Nothing seeds real institutions or creates a staff
account. A staff account must be provisioned with M01 second-factor enrollment.

The directory alone needs DATABASE_URL. For private operations follow the
[identity guide](identity.md) for HTTPS, delivery, cookies and CC_IDENTITY_KEY.
An example server allowlist for onboarding without media follows.

```powershell
$env:CC_MODULES="identity.sessions,identity.email,identity.signup,profiles.fan,profiles.artist,institutions.directory,institutions.membership"
go run ./cmd/server
```

| Switch | Responsibility |
| --- | --- |
| profiles.fan | Private fan reads and partial edits |
| profiles.artist | Artist reads, edits, public URLs, conversion, reports and staff decisions |
| profiles.media | Private storage, draft uploads, previews and approvals. Artist publication also requires profiles.artist |
| institutions.directory | Public institution search and detail |
| institutions.membership | Staff registration and retirement, missing requests, affiliation selection and transfers. Artist creation also requires profiles.artist |
| profiles.cleanup | Worker-only deletion processing, independent of public feature flags |

Account deletion and restoration remain mounted with the M01 session core.
Keep identity.sessions active during feature pauses. Run the cleanup worker
regularly with profiles.cleanup. Add profiles.media and storage credentials
for object removal. Check profiles.cleanup for unfinished media deletion.
The worker handles up to 25 due accounts and 25 media objects per invocation.

## Profile setup

Send X-CC-Request with value 1 for POST, PATCH and DELETE. Use the current
access cookie. A private fan starts with version 0 and an empty username.
PATCH /v1/me/profiles/fan with JSON to initialize the name, or create the
artist directly. A fan may omit institution. The country is always NG.

```json
{
  "version": 0,
  "username": "Tobi Grey",
  "details": {"favourite_genres": ["Afrobeats", "Soul"]}
}
```

For an artist, choose an active ID from GET /v1/institutions. POST
/v1/me/profiles/artist with the latest version. The following ID illustrates
the format. Existing accounts can keep their username by omitting it.

```json
{
  "version": 1,
  "institution_id": "8204a052-f349-44db-98a1-f4eda40d80a1",
  "details": {"primary_genre": "Soul", "full_name": "Tobi Grey"},
  "privacy": {"full_name": false}
}
```

Read /v1/me/profiles/artist or /v1/me/profiles/fan for the current version.
Send only changed fields on PATCH. Shared name and version span both roles.
Omitted fields retain their previous values. To clear optional text or a
media reference send an empty string. Send an empty array to clear a list
or an empty streaming_links object to remove all streaming links. Fan and
artist details are independent. The profile edit limit is 30 saves per hour.

A 409 means reload before retrying. The version may be stale, a username
may be taken or reserved, or a cooldown may still apply. Keep the same
permanent artist UUID across renames. Use the returned public URL as-is.
The public projection omits contact information, birth date, gender, private
preferences and hidden fields. The API applies no-store and sends noindex
when indexing is disabled. Sharing is a client presentation preference.

Each enabled privacy control for future data sources is stored now. Medals,
social counts, following lists, online presence and recent activity will
require their respective read models before presentation. Profile completion
uses the eight available criteria out of 80 points. No verification-only
fields are collected. Completion never controls eligibility.

## Institution administration and transfers

Freshly authenticated staff register recognized Nigerian institutions via
POST /v1/admin/institutions. Supply name, initials, state, kind and optional
aliases, approved domains and faculty/department pairs. Staff assess
recognition before registration. One institution covers all locations.
Retire via DELETE /v1/admin/institutions/{id}. Search by q and page using
next_cursor as cursor. Page size is 25. POST /v1/me/institution-requests
records a missing institution for later review. With the institutions role,
open /staff/institutions to read GET /v1/admin/institutions. The queue
groups trimmed, case-insensitive name and state pairs without returning
requester IDs. It pages 25 at a time. Names already registered as a
directory name or alias, including retired listings, are excluded.
Staff still verify recognition independently. See the
[workflow test](../testing/phase-19-19.md).

Use POST /v1/me/transfers with version and institution_id. Active artists
wait 90 days from initial selection and after each transfer. An inactive
artist whose institution retired may also transfer to permit reactivation.
The old department is cleared. Existing fan affiliation is unaffected.
The period lookup remains available when public directory search is off.
Alumni assignment and student verification are deferred.

## Media and moderation

Set CC_R2_BUCKET_URL to the HTTPS R2 account endpoint with one private
bucket path, plus CC_R2_ACCESS_KEY and CC_R2_SECRET_KEY. Limit permissions to
the profile prefix. Keep the bucket private. Use the API as the CDN origin
and respect no-store until an invalidation policy is deployed.

1. POST raw JPEG, PNG or WebP bytes to /v1/me/media?kind=fan, artist or cover.
   Pictures accept 5 MiB and covers 10 MiB. The decoder caps dimensions at
   8192 per side and 16 million pixels. It center-crops and downsizes to at
   most 512 by 512 or 1200 by 400, then writes a fresh metadata-free JPEG.
2. List your pending and approved uploads with GET /v1/me/media.
   Preview GET /v1/me/media/{id}. Cancel with DELETE on the same route.
   The existing profile image stays active. Drafts expire after 24 hours
   when the media cleanup worker runs.
3. GET /v1/admin/media lists pending artist photos and covers from other
   accounts. Both lists return up to 25 items. Pass next_cursor as cursor
   until it is empty. A different freshly authenticated moderator reviews drafts and
   approves via POST /v1/admin/media/{id}/approve. Private fan pictures skip
   public moderation and cannot be read from the public route.
4. PATCH the matching profile with version and picture_id or cover_id.
   Only the active public derivative resolves at /v1/media/{id}.

Report suspected impersonation, an inappropriate name or image, or inaccurate
membership via POST /v1/artists/{id}/reports. Staff with fresh proof can read
the moderation version and flags at GET /v1/admin/artists/{id}, then PATCH
with version and action. A report never imposes sanctions.

In [Artist administration](../testing/phase-19-21.md), moderators load an
artist by UUID and supply an audit reference. Verification and official
institution status are independent flags. Suspension requires another
moderator to repeat the same decision within 24 hours using the proposal
ID, reference and unchanged version. Review the current state again after
a conflict. Reinstatement clears administrative suspension only. Separate
case enforcement and owner deactivation still apply.

## Conversion, deletion and tests

Use a fresh M01 proof before DELETE /v1/me/profiles/artist or POST
/v1/me/profiles/artist/reactivate. Fan-only conversion retains the name and
artist UUID. Reactivation requires 30 days and an active institution.

DELETE /v1/me with fresh proof hides the artist immediately and revokes
sessions. To restore, sign in again, complete reauth and POST /v1/me/restore
before 30 days elapse. After the deadline the cleanup worker erases current
identity, personal profiles and membership data. Original badge rows stay
untouched. Consumers must use the cleanup record for anonymous attribution.
[M05](music.md) archives published songs during conversion or final erasure.
[M06](integrations.md) disconnects grants on conversion or pending deletion.
[M07](engagement.md) retains follows during inactivity and removes inbound
artist relationships on final erasure. Snapshots and rename notices await M09 and M12.

Use a disposable migrated TEST_DATABASE_URL and run go test -count=1 ./...
from apps/api. Tests use generated accounts, an in-memory object store and
synthetic institutions. Live R2 permissions, CDN routing, directory population
and end-to-end staff operations need deployment verification.
