# Phase 19.3 account and profile integration

[Phase 19.4](phase-19-4.md) extends this baseline with artist studio
writes, artwork, review and scheduled publication.

Use the [local stack instructions](phase-19-2.md) for installation and
HTTPS. Run `npm test` in `infrastructure/local` for the disposable Chrome
test or `npm start` for interactive use. Choose the fictional Local Test
University (LTU). This fixture is inserted only into the temporary database.
No directory entry, staff identity or grant is added by production migrations.

## Profile routing

The private fan response now includes `has_artist`. The API derives this
boolean from the existing owner query, including inactive artist records.
It does not expose the artist ID or add a public field. An older server
may omit the indicator. Only in that case does the client treat a 404
from the artist lookup as evidence of a fan-only account.

```mermaid
sequenceDiagram
  participant B as Browser
  participant G as Go API
  participant P as PostgreSQL
  B->>G: GET /v1/me/profiles/fan
  G->>P: Read owner and artist in one snapshot
  G-->>B: Version and has_artist
  alt Version zero
    B->>G: Search active institutions
    alt Artist
      B->>G: POST artist details and campus
      G->>P: Create owner, artist and membership atomically
    else Fan
      B->>G: GET campus highlights
      B->>G: PATCH fan name and affiliation
      B->>G: PUT selected artist follows after save
    end
  else Existing artist
    B->>G: GET /v1/me/profiles/artist
  else Existing fan only
    B->>B: Render fan dashboard
  end
```

## Local scope

The identity baseline adds profiles.fan, profiles.artist,
institutions.directory and institutions.membership for setup. Campus
suggestions and follows use discovery.institutions and
engagement.artist_follows. Dashboard reads use badges.collections,
notifications.inbox and music.drafts. Database permissions target these
workflows, including the analytics affiliation trigger. The worker still
handles email delivery only. Studio writes, media storage, staff workflows,
and external providers are outside this check.

## Chrome verification on 2026-12-27

Two isolated browser contexts signed up by email against the same fresh
cluster. Artist creation returned 201. Reload preserved the name, campus,
genre, biography and artist ID. The fan selected that artist from the
campus directory. Fan setup returned 200 and the follow returned 204.
The saved artist appeared in the private library after reload.

Both dashboards loaded without HTTP errors on the observed API calls.
Refresh rotated the cookie and retained profile access. After logout the
profile and device list returned 401 as expected. Discovery also recovered
from unavailable and incomplete capability lists. The highlights query
requires the moderation sanction predicate, and follow throttling reads
engagement.policy even on a newly created account.
