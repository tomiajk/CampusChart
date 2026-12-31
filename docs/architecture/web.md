# Phase 18 public chart reader

19 December 2026 · Implemented in apps/web

```mermaid
sequenceDiagram
    participant B as Browser
    participant W as Next.js server
    participant G as Go API
    B->>W: GET /
    alt CC_API_ORIGIN absent
        W-->>B: Labelled sample with artist and song tabs
    else API configured
        W->>G: GET /v1/charts?offset=n
        W-->>B: Current editions, empty, disabled or error state
        B->>W: GET /editions/{id}
        W->>G: GET /v1/editions/{id}
        opt Valid edition
            loop Up to eight concurrent reads within a shared time budget
                W->>G: Public artist or song by non-null ID
            end
        end
        W-->>B: Official order with available labels, missing page or error
    end
```

M09 owns placement order and movement. Optional M02 and M05 reads provide
current labels. A missing name leaves the public identifier available in
the expanded row. Erased placements have no lookup. The Phase 17 restricted
reader exposes neither catalogue. No browser cookies or credentials are
forwarded. See [decision 018](../decisions/018-web.md).

## Artist and song detail routes

```mermaid
sequenceDiagram
    participant B as Browser
    participant W as Next.js
    participant API as Public Go API
    B->>W: GET /artists/{id} or /songs/{id}
    alt Sample mode
        W-->>B: Prototype fixtures and shared chart snapshots
        B->>B: Store preview reactions locally
    else Configured API
        W->>API: GET public artist or song by UUID
        alt Hidden or missing
            W-->>B: Not found
        else Valid public identity
            opt Song
                W->>API: Read visible artist and approved links
            end
            W->>API: Read public medals when available
            opt Edition supplied
                W->>API: Read official placements without profile lookups
            end
            W-->>B: Public fields and matching chart context
        end
    end
```

Chart names link only when identified. M02 and M05 provide public subjects.
M06 links and M10 medals are optional. The M09 edition query is a hint.
Only a matching subject and kind may use its placement. Public pages send
no account mutations. Sample actions use separate cc.preview keys.

## Explore and Following

Implemented in the App Router with shared navigation. The browser uses
the URL for filters and return context. Sample profile controls and
Following subscribe to the same local storage keys. Session storage
keeps up to five recent sample searches. Neither feeds M08.

```mermaid
sequenceDiagram
    participant B as Browser
    participant W as Next.js
    participant D as M11 discovery
    B->>W: GET /explore with optional filters
    alt Sample mode
        W-->>B: Searchable fixture catalogue
        B->>B: Filter local songs, artists and campuses
    else Configured API
        W->>D: Public GET /v1/explore
        opt Search or filters
            W->>D: Public GET /v1/search with optional cursor
        end
        W-->>B: Visible cards and detail links
    end
    B->>W: GET /following
    alt Sample mode
        W-->>B: Read local follows against weekly sample ranks
    else No M01 access cookie
        W-->>B: Sign-in message
    else Configured API with session
        W->>D: GET /v1/me/following with access cookie only
        D-->>W: Releases or authorization failure
        W-->>B: Private no-store response
    end
```

The private read rejects redirects and requires HTTPS outside loopback.
The public deployment does not gain discovery or identity permissions
through this change. Sign-in, refresh and relationship writes remain
future work. See [M11](../modules/discovery.md).

## Campus pages

The shared menu links to /campuses. Explore institution cards use
/campuses/{id}. The sample uses campus initials and the existing chart
snapshots. Configured requests accept institution UUIDs only.

```mermaid
sequenceDiagram
    participant B as Browser
    participant W as Next.js
    participant M as M03 directory
    participant D as M11 discovery
    B->>W: GET /campuses with optional q and cursor
    W->>M: GET /v1/institutions
    M-->>W: Active institutions and next cursor
    W-->>B: Campus cards or directory state
    B->>W: GET /campuses/{id}
    W->>D: GET /v1/institutions/{id}/highlights
    alt Highlights available
        D-->>W: Institution and public sections
        W-->>B: Visible placements, release and M09 edition links
    else Highlights unavailable
        W->>M: GET /v1/institutions/{id}
        W-->>B: Identity with unavailable notice, missing page or error
    end
```

These public server reads forward no cookies. M11 supplies positions
and gains. Suppressed identities are skipped without renumbering.
The 12-week spotlight and Past champions use only browser prototype
fixtures in sample mode. No archive is synthesized for API responses.

## Chart filters and history

```mermaid
sequenceDiagram
    participant B as Browser
    participant W as Next.js
    participant API as M09
    B->>W: Open Charts or follow campus chart link
    alt Sample reader
        W-->>B: Chart selection and prototype snapshots
        B->>B: Apply filter draft to URL or discard
        B->>B: Select recording and count placements through edition
    else Configured API
        W->>API: GET /v1/charts?offset=n
        W-->>B: Filterable page of latest summaries
        B->>W: Open permanent edition
        W->>API: GET /v1/editions/{id}
        opt Series ID present
            W->>API: GET /v1/charts/{series}/editions?offset=n
        end
        W-->>B: Official board with available archive controls
    end
```

M09 lists at most 50 summaries per request with no server-side campus or
cadence filter. The web directory explicitly scopes filtering to one
page. Campus names are enriched from the first M03 directory page when
available. Other campuses use their IDs. Archive controls use the
returned series order and preserve edition IDs. Missing or invalid
history does not hide an otherwise readable edition. The archive
navigator never fills gaps with samples.

## Artist and song medals

The profile preview and nested /medals route use the same server component.
M02 or M05 must expose the subject before the collection renders. Public
M10 timelines page by 50 occurrences. The preview prioritizes pins in the
first page and shows up to three items. Older pins can still appear on later
collection pages. Missing catalogue titles fall back to readable codes.

```mermaid
sequenceDiagram
    participant B as Browser
    participant W as Next.js
    participant M as M10
    alt Sample subject
        W-->>B: Artist fixtures or sample song podiums
        B->>B: Select medal and theme, prepare PNG locally
        alt User selects Save PNG or file sharing unavailable
            B->>B: Download PNG
        else User selects Share with file support
            B->>B: Open system sheet, stop on cancellation
        end
    else Visible configured subject
        W->>M: GET public subject badges with offset, no-store
        opt Nonempty timeline
            W->>M: GET public badge definitions
        end
        W-->>B: Active matching occurrences and available M09 links
    end
```

Only the sample branch offers export. The browser discards stale image
conversions on style change or unmount. Public data never enters the
card generator. See [M10 scope](../modules/badges.md).

## Account access and first profile

```mermaid
sequenceDiagram
    actor U as Visitor
    participant W as Web browser
    participant I as M01 identity
    participant P as M02 profiles
    participant D as Directory and discovery
    participant L as M07 library
    U->>W: Sign up or sign in
    alt Sample mode
        W->>W: Simulate codes or Google selection
        W->>W: Save preview only on completion
    else Configured HTTPS origin
        W->>I: Email challenge and verification or Google popup
        opt Additional proof or session limit
            W->>I: Continue with factor or chosen session
        end
        I-->>W: Session cookies
        W->>P: Read owner profile
        alt Uninitialized profile
            W->>D: Find campus and optional suggestions
            W->>P: PATCH fan or POST artist with version zero
            P-->>W: Saved profile
            opt Selected fan follows
                W->>L: PUT each selected artist
                W-->>U: Report any partial failure
            end
        else Existing profile
            W-->>U: Show account summary
        end
    end
```

Leaving setup discards unsaved fields. An issued M01 session can
outlive the form. Sign out explicitly to end it. See the
[web decision](../decisions/018-web.md).

## Private dashboard and editor

```mermaid
sequenceDiagram
    actor O as Owner
    participant W as Browser
    participant P as Go profiles
    participant R as Optional owner modules
    participant I as Go identity
    O->>W: Account, Edit profile or Settings
    alt Local preview
        W->>W: Read active preview and browser collections
        W->>W: Keep role drafts separate and save on submit
    else Configured same-origin HTTPS
        W->>P: Read fan and optional artist profile
        P-->>W: Owner fields and current version
        opt Dashboard
            W->>R: Fan library, recap and progress or artist songs and analytics
            R-->>W: Private results or per-section error
        end
        opt Profile edit
            W->>P: Stage any changed images
            W->>P: PATCH role with version and edited fields
            P-->>W: Updated owner or conflict
        end
        opt Settings
            W->>I: List sessions and revoke only after confirmation
            W->>P: PATCH artist visibility with version
            W->>R: Read or patch notification preferences with own version
        end
    end
```

These are independent actions. The Next.js routes render an unindexed
shell. Private JSON requests use the browser session and no-store.
The configured song list supplies version and publication status only.
Public links use existing artist and published song routes. Neither
preview role changes nor demo account deletion call Go.

## Artist studio

```mermaid
sequenceDiagram
    actor A as Artist
    participant W as Web browser
    participant P as M02 profiles
    participant M as M05 music
    participant L as M06 links
    A->>W: Open My music or Add song
    alt Local artist preview
        W->>W: Read artist drafts and separate approved copies
        W->>W: Simulate independent release and ownership decisions
        W-->>A: Profile preview of visible approved releases
    else Configured HTTPS origin
        W->>P: Read current owner role
        W->>M: Read owner list and visible song details
        W->>M: Read genre and language terms
        opt Artwork selected
            W->>M: Stage square image
        end
        W->>M: Create with request ID or replace metadata with version
        M-->>W: Song ID and version or conflict
        opt Saved song and link permissions
            W->>L: Preview URL for owned song
            W->>L: Declare claim after artist confirmation
        end
        A->>W: Affirm rights and submit saved revision
        W->>M: Submit version with declaration v1
        W->>M: Reload owner detail and decision history
        opt Owner action allowed for current state
            W->>M: Withdraw, cancel schedule, archive or restore with version
            W->>M: Reload authoritative release state
        end
    end
```

The studio sends no staff decisions. See [music review](music.md) for
backend processing. Platform metrics and approval never enter chart scoring.

## Private artist and song analytics

```mermaid
sequenceDiagram
    actor A as Artist
    participant W as Next.js browser client
    participant P as Existing profile and catalogue APIs
    participant R as M13 reports
    A->>W: Open dashboard overview or studio song report
    alt Local artist preview
        W->>W: Check active role and match original recording
        W->>W: Aggregate fixed sample windows and preserve release gaps
        opt Export measured selection
            W-->>A: Local aggregate CSV
        end
    else Configured same-origin HTTPS
        W->>P: Resolve current artist
        W->>R: Read private overview or song for selected period
        R-->>W: Aggregates and series or unavailable
        opt Authorized result
            W->>P: Resolve optional song and campus labels
            opt Show likes and saves
                W->>R: Read up to five corresponding song reports
            end
            opt Export measured selection
                W->>R: POST export period and optional song ID
                R-->>W: Ready selection ID
                W->>R: Download selection with current session
                R-->>W: Rechecked CSV or error
            end
        end
    end
```

Only the private shell renders before owner resolution. Report requests
bypass shared caches. Changing scope discards in-flight results. See
[M13 processing](analytics.md) for authorization, suppression and expiry.

## Private notification centre

```mermaid
sequenceDiagram
    actor U as Signed-in visitor
    participant W as Web browser
    participant P as M02 profile
    participant N as M12 notifications
    U->>W: Bell or Account settings
    alt Local preview
        W->>W: Seed active role once and read saved inbox
        W->>W: Apply topic preferences before adding new samples
        W->>W: Persist read changes with the preview account
    else Configured HTTPS origin
        W->>P: Resolve current profile
        W->>N: Read role count and separate account count
        W->>N: List role messages with optional unread filter and cursor
        N-->>W: Items, decimal cutoff and next cursor
        alt Mark all read
            W->>N: POST role and first-page cutoff
        else Toggle one
            W->>N: PATCH read state and role
        else Open
            W->>N: POST open with role
            N-->>W: Rechecked typed target or unavailable
        end
        W->>N: Refresh unread count
        opt In-app preferences
            W->>N: GET version and current choices
            W->>N: PATCH version and one topic
            N-->>W: Updated choices or conflict requiring reload
        end
    end
```

The browser polls counts every 15 seconds while visible and refreshes
on visibility changes and successful mutations. Loading older pages
never moves the initial read boundary. The browser maps typed targets
to known local routes. See [M12 delivery](notifications.md) for worker
processing, independent channels and retention.

## Artist verification · 20 December 2026

The private web pages reuse account loading. Only the configured status
page reads the public M02 badge. No application endpoint or M04 dependency
is introduced.

```mermaid
sequenceDiagram
    actor Artist
    participant Web as Account pages
    participant Local as Browser preview
    participant API as Existing profiles API
    Artist->>Web: Open verification or status
    alt Sample artist
        Web->>Local: Read profile and campus
        Artist->>Web: Simulate approval or reset
        Web->>Local: Save campus state and optional inbox alert together
        Web-->>Artist: Show sample status
    else Configured artist viewing status
        Web->>API: GET /v1/artists/{id}
        API-->>Web: Public artist or error
        Web-->>Artist: Matching badge value or retry
    else Fan or signed out
        Web-->>Artist: Artist-only message or sign-in
    end
```

## Connected music platforms · 20 December 2026

The private artist page uses existing M02 and M06 operations. The preview
stores simulated grants and artist links on the artist profile. Studio
suggestions read those grants separately from saved song versions.

```mermaid
sequenceDiagram
    actor Artist
    participant Web as Artist platforms
    participant API as Existing Go API
    participant Google as Google consent
    Artist->>Web: Open from dashboard or settings
    Web->>API: GET /v1/me/connections
    API-->>Web: Channel list or unavailable
    opt Configured YouTube consent
        Web->>API: POST /v1/me/connections/youtube
        API-->>Web: Authorization URL
        Artist->>Google: Continue in separate tab
        Google->>API: Redirect browser to registered callback
        API-->>Artist: JSON result in consent tab
        Artist->>Web: Refresh connections
        Web->>API: GET /v1/me/connections
    end
    opt Change a public profile link independently
        Web->>API: PATCH artist profile with version and full streaming_links
        API-->>Web: Updated profile or error
    end
```

## Platform versions and ownership review · 20 December 2026

The studio and connected platforms page share the private song editor.
Sample matches use browser storage and simulated review. Configured mode
uses the existing [M06 API](../modules/integrations.md). Staff decisions
remain outside the artist frontend.

```mermaid
sequenceDiagram
    actor Artist
    participant Web as Artist studio
    participant API as Existing M06 API
    Artist->>Web: Choose a saved song
    opt Connected channel
        Web->>API: Preview video by connection and video ID
        API-->>Web: Suggested video title and URL
    end
    Web->>API: Preview pasted or suggested URL for song
    API-->>Web: Normalized destination and claim ID
    Artist->>Web: Confirm attribution and permission
    Web->>API: Submit claim ID and declaration
    Web->>API: Read owner claims
    API-->>Web: State, version and review feedback
    opt Evidence requested
        Artist->>Web: Provide private evidence and renew declaration
        Web->>API: Resubmit with claim version
    end
    opt Preferred destination or unlink
        Web->>API: Submit versioned change
        API-->>Web: Success or conflict requiring refresh
    end
```

## Reporting and appeals · 20 December 2026

The public pages render report controls with public identifiers. Private
history loads in the browser on a dynamic, non-indexed page via same-origin
requests with caching disabled. The sample branch stores receipt metadata
only. Signed-in preview receipts follow the browser account across role
switches. Guest previews are separate and shared on that browser.

```mermaid
sequenceDiagram
    actor User
    participant Web as Artist, song or studio
    participant Cases as Private case page
    participant API as Existing M14 API
    User->>Web: Select issue or ownership dispute
    alt Guest safety or rights
        Web->>API: POST /v1/reports/guest with public location
        API-->>Web: Receipt without status access
    else Signed-in report
        Web->>API: POST /v1/reports with typed target
        API-->>Web: Receipt ID
        User->>Cases: Open saved receipt link
        Cases->>API: GET /v1/me/reports/{id}
        opt Open information request
            Cases->>API: POST private response with ticket ID and version
        end
    end
    User->>Cases: Open decisions or reviewed release
    Cases->>API: GET /v1/me/moderation for affected-party history
    opt Eligible appeal
        Cases->>API: POST /v1/appeals with decision or submission ID
        API-->>Cases: Appeal receipt
        Cases->>API: GET /v1/me/appeals/{id}
    end
```

See [M14](moderation.md) for staff decisions, eligibility and enforcement.
No staff actions or file uploads are exposed in this frontend.

## Staff moderation · 20 December 2026

Staff routes are dynamic and excluded from indexing. Only the configured
browser session requests the queue or an individual case. Requests use
same-origin credentials and no-store. Queue links disable prefetch because
detail access is audited. The preview uses isolated fictional records in
session storage and discards entered reasons.

```mermaid
sequenceDiagram
    actor Reviewer
    participant Web as Staff workspace
    participant Identity as Existing M01 and M15
    participant Cases as Existing M14 API
    opt Staff verification needed
        Reviewer->>Web: Request code and supply both factors
        Web->>Identity: Reauthenticate and open staff session
        Identity-->>Web: Staff cookie or denial
    end
    Web->>Cases: GET /v1/staff/cases
    Cases-->>Web: Scoped queue without evidence
    Reviewer->>Web: Open one case
    Web->>Cases: GET /v1/staff/cases/{id}
    Cases-->>Web: Audited detail or denial
    Reviewer->>Web: Select action and enter private reason
    Web->>Cases: POST transition or decision with current version
    alt Stale version or lost access
        Web-->>Reviewer: Clear evidence and require fresh access
    else Decision or handoff
        Web-->>Reviewer: Show returned state and clear case
    else Continuing investigation
        Web->>Cases: Reload authorized detail
    end
```

The audit header contains only an opaque case reference. Review reasons
travel in the private command body. The server decides role, scope,
conflicts and second-person approval under [M14](moderation.md) and
[M15](staff.md). The dashboard never queries the staff-wide operations API.

## Staff administration · 20 December 2026

Dynamic staff pages share navigation with moderation. Each section reads
its own resources through the existing same-origin, no-store web client.
The browser never grants authority. See [M15](staff.md) for server-side
role checks, session invalidation and append-only audit requirements.

```mermaid
sequenceDiagram
    actor Proposer
    actor Reviewer
    actor Recipient
    participant Web as Staff workspace
    participant API as Existing M01 and M15 API
    Proposer->>Web: Choose account, role, scope and duration
    Web->>API: POST staff/grants with principal version and reference
    API-->>Web: Pending proposal or conflict
    Reviewer->>Web: Review unchanged proposal
    Web->>API: POST staff/approvals/{id}
    API-->>Web: Invitation ID or denial
    Reviewer-->>Recipient: Share ID privately outside the app
    Recipient->>Web: Enter invitation ID and reference
    Web->>API: Reauthenticate using email and authenticator
    Web->>API: POST staff/invitations/{id}/accept
    API-->>Web: Granted or rejected
    opt Revoke existing access
        Proposer->>Web: Confirm revocation with reference
        Web->>API: DELETE staff/grants/{id}
    end
```

The platform snapshot uses staff/dashboard. Audit logs use staff/audit
with the last numeric ID as an exclusive cursor. Grant and approval pages
use UUID cursors. The client renders an allowlist of event fields. Sample
mode uses tab-local fixtures, with separate simulated actors for each step.

### Staff operations (Phase 18)

The three dynamic pages share staff navigation and session controls. With
an API origin, the browser makes uncached same-origin requests and keeps
operational records in memory. The existing [staff service](staff.md)
checks permissions, independence, incident ownership and concurrency.
Without an origin the tab simulates changes against fictional records.

```mermaid
sequenceDiagram
    actor Operator
    participant Web as Staff pages
    participant API as M15
    Operator->>Web: Select operations, alerts or incidents
    Web->>API: GET snapshot or queue
    API-->>Web: Current records
    Operator->>Web: Choose action and enter business reference
    Web->>API: POST retry, review or open, or PATCH incident version
    alt Accepted
        API-->>Web: Acknowledgement
        Web->>API: Reload affected view
    else Conflict or denied
        API-->>Web: Error
        Web->>Web: Clear records and request refresh or renewed access
    end
```

### Staff chart publication (Phase 18)

Dynamic publisher pages use the same uncached, same-origin staff client.
The API has no proposal list. Publishers hand off an ID privately. The
browser displays server order without recomputing rank. See the existing
[M09 transaction](charts.md) for eligibility and publication guarantees.
The disconnected preview substitutes tab-local fixtures for this sequence.

```mermaid
sequenceDiagram
    actor A as Preparer
    participant UI as Staff charts
    participant API as Go M09
    actor B as Independent publisher
    A->>UI: Choose series and closed period
    UI->>API: POST staff/editions with audit reference
    API-->>UI: Private proposal
    A->>B: Share ID privately
    B->>UI: Load proposal by ID
    UI->>API: GET staff/editions/{id}
    API-->>UI: Ordered candidates, notice and checksum
    B->>UI: Confirm review
    UI->>API: POST staff/editions/{id}/publish with checksum and audit reference
    alt Successful or already published
        API-->>UI: Edition and revision receipt
    else Held or denied
        API-->>UI: Error
        UI->>UI: Clear review and require fresh lookup
    end
```

### Private ranking and integrity (Phase 18)

The dynamic staff pages use uncached same-origin requests. Results and
evidence remain in component memory. In preview mode local examples
replace [M08](../modules/ranking.md) and never reach chart activation.

```mermaid
sequenceDiagram
    actor Staff
    participant UI as Ranking pages
    participant API as M08
    participant Worker
    Staff->>UI: Select Lagos window
    UI->>API: POST ranking-runs with request ID and audit reference
    API-->>UI: Run ID and state
    Note over Worker: Process frozen inputs in the ranking store
    Staff->>UI: Load run and filters
    UI->>API: GET ranking-runs/{id}
    API-->>UI: Status or private page
    UI->>API: GET ranking-decisions for event or song
    API-->>UI: Newest decisions first
    Staff->>UI: Submit independent review
    UI->>API: POST evidence and previous decision ID
    API-->>UI: Receipt or conflict requiring fresh lookup
```

### Staff medals and awards (Phase 18)

The dynamic awards page uses uncached same-origin requests. The public
collection supplies active artist and song occurrences. Review by number
works independently of collection visibility. The browser keeps staff
commands in memory. The disconnected demo shares a fictional proposal
with edition review. See [award replay](badges.md) for worker behavior.

```mermaid
sequenceDiagram
    actor A as Awards reviewer
    participant UI as Staff awards
    participant API as Go API
    actor B as Independent reviewer
    A->>UI: Select occurrence and give reason and reference
    UI->>API: POST revoke
    API-->>UI: Pending approval ID
    A->>B: Privately hand off command and approval ID
    B->>UI: Repeat command within 24 hours
    UI->>API: POST revoke with X-CC-Approval
    API-->>UI: Revoked or denied
    opt Eligible manual hold
        UI->>API: POST reconsider with new review reason
        API-->>UI: Hold released for worker validation
    end
    opt Placement correction by publisher
        UI->>API: GET current edition
        API-->>UI: Series and latest revision
        UI->>API: POST correction proposal with public notice
        API-->>UI: Proposal ID for independent edition review
    end
```

### Staff music submissions (Phase 18)

The dynamic staff page reads the oldest pending submissions in pages of
50. Same-origin requests bypass the browser cache. A private JPEG uses a
temporary object URL that is revoked on replacement or leaving the review.
The disconnected preview holds fictional decisions in memory. See
[M05](../modules/music.md) for server eligibility and worker publication.

```mermaid
sequenceDiagram
    actor Reviewer
    participant UI as Staff submissions
    participant API as Go M05
    Reviewer->>UI: Open queue and select submission
    UI->>API: GET queue then submitted revision
    API-->>UI: Version, metadata and duplicate hints
    opt Mark submitted work in review
        UI->>API: POST start with observed version and reference
        API-->>UI: Updated song version
    end
    Reviewer->>UI: Inspect cover
    UI->>API: GET private artwork by submission ID and size
    API-->>UI: JPEG or access error
    Reviewer->>UI: Confirm decision
    UI->>API: POST current version, decision and audit reference
    alt Accepted
        API-->>UI: Updated release state
        UI->>API: Refresh queue
    else Conflict or denied
        UI->>UI: Clear private details and require fresh lookup
    end
```

### Staff platform ownership (Phase 18)

The dynamic staff page keeps loaded claims and evidence in memory. It
requests uncached pages of 50 from the same origin. The browser checks
the destination against the provider and recording before offering an
external link. Provider visits require explicit user action. In preview
mode fictional data replaces [M06](../modules/integrations.md).

```mermaid
sequenceDiagram
    actor Reviewer
    participant UI as Platform ownership
    participant API as Go M06
    Reviewer->>UI: Open queue or load more
    UI->>API: GET staff/links with offset
    API-->>UI: Claims and open report categories
    UI->>UI: Compare provider and recording across loaded songs
    Reviewer->>UI: Select claim and enter decision, feedback and reference
    UI->>API: POST versioned decision with audit reference
    alt Committed
        API-->>UI: 204
        UI->>API: Reload queue from first page
    else Conflict or denied
        API-->>UI: 409 or 403
        UI->>UI: Clear loaded claims and evidence
    end
```

### Editorial discovery (Phase 18)

The dynamic editorial page uses public search to select targets and the
shared Explore row for previews. Staff requests use the uncached same-origin
client. [M11](../modules/discovery.md) provides lookup by ID. The page
remembers its own proposals in memory to hide self-approval controls.
Go checks independence and visibility on every approval. The disconnected
preview simulates both editors without changing public discovery.

```mermaid
sequenceDiagram
    actor A as Proposing editor
    participant UI as Editorial
    participant API as Go M11
    actor B as Reviewing editor
    A->>UI: Choose target and placement window
    UI->>API: POST discovery-picks with reason and audit reference
    API-->>UI: Pick ID
    A->>B: Share ID privately
    B->>UI: Load placement preview
    UI->>API: GET discovery-picks/{id}
    API-->>UI: Visible target, author, reason, window and approval status
    B->>UI: Confirm independent review
    UI->>API: POST discovery-picks/{id}/approve with audit reference
    alt Approved
        API-->>UI: 204
    else Conflict or access denied
        API-->>UI: Error
        UI->>UI: Clear preview and require a fresh lookup
    end
```

### Customer support (Phase 18)

The dynamic support page uses the existing same-origin staff client.
The account ID appears in the API path. The case reference travels in
the X-CC-Reason header. Results stay in memory. The disconnected preview
uses fictional records. See [M15](staff.md) for access and auditing.

```mermaid
sequenceDiagram
    actor Agent as Support staff
    participant UI as Account lookup
    participant API as Go M15
    Agent->>UI: Submit account UUID and case reference
    UI->>UI: Clear previous result and validate inputs
    UI->>API: Uncached GET staff/support/{id} with case reference
    alt Authorized and valid
        API-->>UI: Account ID, masked email and creation time
        UI->>UI: Verify ID and email mask before display
    else Denied or invalid response
        UI->>UI: Discard contact data and show recovery guidance
    end
    Agent->>UI: Edit inputs or clear lookup
    UI->>UI: Cancel outstanding request and clear result
```

## Phase 18 recovery and connected detail pages

The browser uses same-origin requests with private reads uncached.
Recovery codes and challenges stay in the form for the current attempt.
The public profile can be cached independently of personal actions.

```mermaid
sequenceDiagram
    participant W as Browser
    participant I as M01 identity
    participant L as M07 library
    W->>I: POST auth/recovery
    alt Manual review
        I-->>W: Review reference only
    else Verified channel
        I-->>W: Challenge ID
        W->>I: POST auth/verify with code and optional factor
        opt Phone proof with new email
            I-->>W: Replacement challenge
            W->>I: POST auth/verify with replacement code
        end
        I-->>W: Session cookies on success
    end
    Note over W,L: On opening a configured artist or song
    loop Per supported action until found or exhausted
        W->>L: GET me/library with action, type and cursor
        L-->>W: Private page or access error
    end
    opt User toggles a loaded action
        W->>L: PUT or DELETE me/library/action/type/id
        L-->>W: 204 or error
        W->>W: Change pressed state only on confirmation
    end
```

The existing API has no single-target membership read. Large collections
can require multiple pages. Navigation aborts outstanding lookups.

## Offline chart access

Implemented in Phase 18.28. The manifest starts at Charts. Production
registers the root-scoped worker from `/sw.js`. Serve the static files
in `apps/web/public` at the origin root alongside Next.js.

```mermaid
sequenceDiagram
    participant B as Browser
    participant S as Service worker
    participant W as Web origin
    participant C as Cache Storage
    participant L as Browser local storage
    S->>W: Fetch offline.html without credentials at install
    S->>C: Store static reader in versioned cache
    B->>S: Navigate to Charts, edition or offline reader
    S->>W: Fetch navigation
    alt HTTP response
        W-->>B: Return response including any HTTP error
        opt Chart rendered with entries
            B->>L: Save title, canonical path, time and display rows
        end
    else Network failure
        S->>C: Match static reader
        C-->>B: Return self-contained reader
        B->>L: Read recent copies and expire old ones
        B->>B: Show requested edition or label fallback
    end
```

The worker ignores other routes, subresources, API calls, mutations
and client-side route data requests. An offline banner links directly
to the reader. Change the cache version in `public/sw.js` whenever the
reader changes. Activation waits for previous clients to close, removes
only obsolete reader caches and claims open clients. Keep the reader
and writer compatible with the versioned snapshot key.

## Account workflows after the completion review

The client uses the existing same-origin request helper with private,
uncached reads. A library return link carries a fixed account origin.
Only the mounted browser app retains the last owner, group and page
cursor. Reloading starts a new visit. Private account data stays outside
the offline reader.

```mermaid
sequenceDiagram
    participant U as Owner
    participant B as Browser
    participant I as M01 identity
    participant P as M02 profiles
    U->>B: Type DELETE and request a code
    B->>I: Start reauthentication
    U->>B: Confirm with code and optional factor
    B->>I: Verify reauthentication
    opt Fresh proof accepted
        B->>P: DELETE /v1/me
        P-->>B: 202 after revoking sessions
        B-->>U: Sign in
    end
    opt Owner signs in again during grace period
        B->>P: Read owner profile
        P-->>B: 403
        B-->>U: Offer restoration conditionally
        U->>B: Request restoration and supply new proof
        B->>I: Challenge and verify
        B->>P: POST /v1/me/restore after successful proof
        P-->>B: 204 on success or denial
        B-->>U: Reload account on success
    end
```

Explore fetches private preferences after rendering public results.
Enabled search history and recommendations load independently. Account
reads dated activity and the award timeline on demand. Pin writes
refresh the timeline. Only the service decides whether an award can be
pinned. Credential checks and the deletion deadline remain server-owned.
