# Institution and catalogue policies

17 December 2026 · Provisionally adopted in revision 26. These are requirements,
not implemented capabilities. Revision 25 defers M04. A declared institution replaces
proof of enrolment wherever earlier proposals required verified student status.
Account authentication, recording rights and review controls still apply.

## M03 · Institution membership

- Scope the MVP to recognized Nigerian tertiary institutions. Include federal,
  state and private universities, polytechnics, colleges of education, monotechnics,
  open and distance learning and specialized tertiary institutions. Exclude
  secondary schools and unrecognized institutions.
- Revision 28 uses the institution as the sole local unit. Model country,
  state, institution, faculty or school and department. Group all locations
  under one institution ID for membership and competition.
- Administrators register institutions. Users can request missing institutions.
  Support public lookup by name, initials and aliases.
- Fans may omit institution. Artists choose one active institution themselves. Keep dated
  membership history without a student verification requirement. Allow transfers
  with a 90-day cooldown for artists. Close the prior interval on transfer.
  Never rewrite old institution placements or medals. Alumni status is supported
  without inferring graduation from estimated dates. Its assignment process
  remains open while M04 is deferred.
- Support institution and nationwide charts. State charts are future
  scope. Do not present membership as verified. Report suspected misrepresentation
  through moderation.

## M05 · Music catalogue

### 5.1–5.3 · Scope and access

Music only for launch. Support singles, tracks, remixes, acoustic and live
recordings, instrumentals, authorized covers and freestyles. Music and lyric
videos are song versions. Model albums, EPs and mixtapes with launch switches
off. Defer DJ mixes, previews and audio hosting. Exclude podcasts, audiobooks
and other non-musical content from music submissions. Future audio arts such
as spoken-word poetry may reuse credits, rights, review, media and publishing
with distinct metadata and competition rules. No commitment to audio hosting.

Free drafts and submission for registered artists. Require artist setup,
rights declaration and complete metadata at submission and artwork at publication.
No minimum completion percentage, student verification, provider account or
recording URL. Support manual input, approved imports and pasted links with
artist confirmation. Restrict third-party submissions to authorized delegates
or staff. No full-song uploads, downloads or distribution in the MVP.
Embeds require provider permission.

### 5.4–5.6 · Identity, fields and limits

Permanent song UUID across revisions, links and release memberships. Allow
multiple providers and versions per provider. Unique recording mapping per
provider and ID. Allow repeated titles across artists. Review same-artist duplicates.

| Required | Limits or conditions |
|---|---|
| Title | 1–150 characters, retain legitimate punctuation, accents and case |
| Primary artist | Up to five primary artists |
| Genre and language | One primary genre, up to three secondary genres, one to five languages |
| Release date | Valid date, original date required on re-release |
| Explicit designation and version type | Mandatory |
| Copyright owner and rights declaration | Private rights data by default |
| Artwork | Mandatory for publication |
| Track number | Mandatory for ordered releases |

Optional description up to 2,000 characters, ten featured artists, ten producers,
20 songwriters, composer, label name up to 150 characters, valid ISRC, positive
duration, album or EP and provider links. Record song ID, submission, publication
and update times automatically.

### 5.7–5.9 · Managed catalogues and artwork

Genres have permanent IDs. Administrators can add, rename, merge or retire them.
Accept suggestions and preserve historical references. Genre never adds points.
Genre charts are future scope.

Initial genres include Afrobeats, Afrobeat, Afropop, Afro-fusion, Afro-soul,
Afro-house, Afroswing, Amapiano, Highlife, Fuji, Juju, Apala, Gospel, Indigenous
rap, Street pop, Alté, African traditional, Afro-gospel, Afro-R&B, Afro-drill,
Hip-Hop, Rap, R&B, Pop, Soul, Jazz, Blues, Rock, Alternative, Electronic, EDM,
Dancehall, Reggae, Drill, Trap, Country, Classical, Instrumental, Lo-fi,
Experimental and Other.

Configurable multilingual options include English, Nigerian Pidgin, Yoruba,
Igbo, Hausa, Ibibio, Efik, Edo, Tiv, Igala, Kanuri, Fulfulde, French, Arabic,
Swahili, Instrumental and Other.

Square JPEG, PNG or WebP up to 10 MB. Minimum 1,000 pixels per side, recommended
3,000. No animation initially. Store private originals in R2 and optimize
64, 128, 256, 512 and 1,024 pixel derivatives server-side for CDN delivery.
Moderate offensive imagery. Review replacements. Album tracks may share artwork.

### 5.10–5.13 · Recordings, credits and collections

- Group audio, videos, lyrics, visualizers, identical recordings, clean and
  explicit edits under one song. Normally group remasters and speed changes.
  Assign linked separate IDs to instrumentals, acoustic and live recordings,
  materially different remixes, re-recordings and covers by other artists.
- Allow collaborations across institutions, with non-students and unregistered
  contributors. Registered co-primary artists must confirm. Require confirmation
  before linking a featured credit to a profile. Use text for unregistered credits.
  Invitations expire in 14 days. Review disputes, additions and removals.
  Restrict ownership transfers to authorized administrators.
- One nationwide song entry and at most one per represented eligible primary
  artist institution. Share one song event history. Guest credits alone confer no
  competitive eligibility. Resolve artist allocations in M08 and medals in M10.
- Collections support 50 tracks, multiple discs, editable ordering, shared
  or individual artwork, collaborators and linked deluxe editions. Reuse single
  IDs and all history. Individual tracks compete. Defer album charts.

### 5.14–5.17 · Limits, approval and release

Configurable limits per artist are 50 active drafts, 10 new individual submissions
per day and 10 pending submissions. Unlimited published and archived records.
Autosave drafts. Remove inactive drafts after 180 days with 14 days' warning.
Allow resubmission. Defer bulk submission.

Separate submission and publication states. Support draft, submitted, in review,
changes requested, approved, scheduled, published, rejected, withdrawn, archived,
restricted and removed. Allow pre-decision withdrawal, corrections and appeals.
Require independent staff approval initially. Target 24–72 hours. No self-approval
or automatic approval. Screen metadata and duplicates automatically. Check explicit
labels and rights. Retain decisions and mandatory rejection explanations.
Reasons include incomplete or misleading metadata, invalid artwork, incorrect
credits, duplicates, rights concerns, unsupported content, impersonation, explicit
mislabelling, ineligibility, manipulated dates and guideline violations.
Review provider links independently.

Publish immediately after approval or schedule up to 180 days ahead in Africa/Lagos.
Allow cancellation and reviewed changes. Preserve original dates for older music
without retroactive chart participation. Defer public countdowns and pre-release pages.

### 5.18–5.20 · Revisions, archiving and duplicates

Allow immediate description edits subject to moderation. Review artwork, title,
credits, genres, languages, rights, explicit flags, original dates and ISRC changes.
Restrict primary artist changes. Independently check links. Version every change,
retain approved public data while edits wait, audit staff corrections and prohibit
changing a song into another recording.

Delete unpublished drafts. Archive published songs, preserving IDs, analytics,
medals and chart history. Hide archived songs from public search and disable
engagement. Mark library entries unavailable. Restore after eligibility checks.
Restrict permanent removal and handle rights and privacy requests separately.

Screen matching provider IDs and ISRC as strong signals. Review title, artist,
duration, date and artwork matches. Defer fingerprinting. No automatic merges.
Authorized staff may merge duplicates with audit history and deduplicated
engagement, preserving credits, links and historical references.

### 5.21–5.24 · Rights, moderation, competition and notifications

Store declaration version and acceptance time covering authority, metadata
accuracy, artwork rights, collaborator attribution, link permissions and policy
compliance. Support evidence requests, reports, disputes, authorized temporary
restrictions, appeals and review of repeat infringement.

Label explicit and clean versions, support filtering and default to hiding
explicit material for known underage accounts. Review age handling before
launch. Moderate offensive artwork and abusive content. Prohibit deception,
impersonation, spam and artificial engagement promotion.

Require approved public availability and an eligible primary artist with a
declared institution. Exclude archived, restricted and duplicate entries. No release
age limit, paid advantage, automatic publication points or provider requirement.
Only eligible first-party activity counts. M08 owns thresholds.

Notify artists of receipt, review, feedback, decisions, scheduling, publication,
archival, restriction, removal, collaboration responses, claims, duplicates,
disputes and link updates. Notify followers of new music, collections and
previously announced releases subject to preferences.

### 5.25–5.27 · Storage and switches

PostgreSQL owns songs, revisions, credits, versions, genres, languages, artwork
references, relationships, releases, ordered tracks, submissions, reviews,
schedules, invitations, rights declarations, dispute references, duplicate
candidates, merge history, managed taxonomies and audit logs. UUIDs for songs
and releases. PostgreSQL full-text search initially. Use optimistic locking,
idempotency keys, Go workers and Redis only as needed. M06 owns provider IDs,
grants and observations. M14 owns moderation cases.

Proposed deployment defaults under the music namespace, subject to the explicit
deployment allowlist:

- On — public, drafts, submissions, review, scheduling, collaborations,
  featured_artists, multiple_primary_artists, remixes, covers, external_links,
  duplicate_detection, artist_archiving, content_reporting, genre_suggestions,
  release_notifications.
- Conditional — imports require an enabled authorized adapter.
- Off — albums, eps, mixtapes, embeds, audio_uploads, previews, automatic_approval,
  bulk_submission, audio_fingerprinting.

Pausing submissions leaves approved music readable. Provider downtime preserves
the song and manual entry. Never bypass review when reviewers are unavailable.
