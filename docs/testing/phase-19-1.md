# Phase 19.1 · Full-stack integration readiness

This is the original planning audit. See [Phase 19 acceptance](phase-19-30.md)
for the final local results, exclusions and outstanding release checks.

22 December 2026 · Reviewed `2cbf658` · OpenAPI 0.16.0

**Ready for a disposable integration environment. Public launch remains blocked.**
The configured web already calls Go in most product areas. The first task is to
prove a single user journey against real local services. A working sample
screen or a matching path does not establish persistence, session continuity,
permission checks or delivery.

| Evidence | Finding |
|---|---|
| [API and switch register](phase-19-1-api.md) | 185 operations on 159 paths. The all-enabled Chi walk and TestContract passed. No missing or extra method/path pairs. |
| [Web routes](../../apps/web/src/app) | 45 page patterns below, plus shared navigation, callbacks and offline access. The standalone HTML prototype is outside the Next.js integration surface. |
| [Client source](../../apps/web/src/features) and [services](../../apps/web/src/services) | 134 operations have an identified web consumer, 48 have no dedicated call identified, two are health probes and one is an alternate appeal path. These counts describe source mapping, not successful requests. |
| [Deployment registry](../../apps/api/internal/modules/modules.go) | 116 values, 71 publicly advertised with all on. Empty configuration exposes only live, ready and capabilities. |
| [Phase 17 acceptance](phase-17.md) and [Phase 18 review](phase-18-completion.md) | Prior local database and restricted API checks, plus browser tests with sample and fixture data. Neither proves the full browser → Go → database → worker journey. |

## How to use the map

Numbers reference the **exact methods, paths, cookies, switches, query
parameters, bodies and responses** in the [operation register](phase-19-1-api.md#operations).
Web names match its Web column. Shared dependencies appear more than once.
Ops covers health probes 2–3. Alias identifies the second appeal path 41.
Gap identifies operations without a dedicated web caller found in this review.
The linked [web diagrams](../architecture/web.md) describe implemented
flows. [Product decisions](../requirements.md) govern eligibility and privacy.
No capability is enabled by this review.

### Public experience and engagement

| Page or surface | Web and operation IDs | Configured flow and boundary |
|---|---|---|
| `/` | Charts 24–25, 27, Detail 11, 139 | Browse current official editions, filter returned rows and open history. Check paging before promising exhaustive filters. Preview tabs and synthetic weeks do not prove a published edition exists. |
| `/editions/[id]` | Charts 27, 25, Detail 11, 139 | Read published placements and enrich available IDs. Preserve order, erased rows and anonymous fallbacks if labels fail. History can be off independently. |
| `/artists/[id]` | Detail 11, Library 65, 67–68, Cases 132–133 | Public UUID profile and artist links. Signed-in follow, like and favourite. Guest and owner reports use common intake. |
| `/songs/[id]` | Detail 139, 11, 142, Library 65, 67–68, Cases 132–133 | Public release, owner label and listening links. Signed-in like and save. Check missing owner and suppressed links separately. |
| `/artists/[id]/medals`, `/songs/[id]/medals` | Medals 12, 141, 22 | Page through public awards, resolve definitions and share locally. Public timelines and owner pins are separate. |
| `/explore` | Explore 29, 134, 52, 90–91, 106–108 | Catalogue, search and filters. Optional signed-in recommendations, history and preferences. Keep public results usable if personalization fails. |
| `/following` | Explore 59 | Private release feed. Signed-out prompt, empty account and disabled feed are distinct. Test fresh and expired access cookies. |
| `/campuses`, `/campuses/[id]` | Campus 31–33, Charts 24–25, 27 | Search the institution directory and open highlights and relevant charts. Retain the institution identity if highlights fail. |
| Header, navigation and offline reader | Account 97, 93, Inbox 87, Charts 24, 27 | Header checks cookie presence only. Bell needs an active account. Production service worker serves the offline reader on navigation failure. Verify saved public display rows only, no private API caching or replay of writes. |

### Identity, profiles and private workflows

| Page | Web and operation IDs | Configured flow and boundary |
|---|---|---|
| `/sign-in` | Access 14–17, 19–21, Account 97, 93 | Email or Google, code or recovery proof, factor challenge and device replacement. Test expired proof, popup cancellation and manual review without granting access. |
| `/sign-up` | Access 14–17, 21, Campus 31, 33, Account 95, 97–98, Library 68 | Establish a session, choose fan or artist, search active campuses, save profile and suggested follows. Fan update and artist creation use different verbs. Optional phone in preview moves to account setup in connected mode. |
| `/account` | Account 93, 95, 97, 44–46, 62, 100–101, Library 65, Access 14, 18, 20–21, 104 | Fan or artist dashboard, add artist, private library, activity, awards, pins, progress, recap and download. Confirm logout and explicit account restoration. A profile 404 alone cannot prove pending deletion. |
| `/account/edit` | Account 75, 77, 93–94, 97–98, Campus 31 | Owner edits, local crop, upload and preview, versioned save. Keep stale-version errors visible. Artist campus changes require a separate transfer. |
| `/account/settings` | Access 14, 21, 35, 111–113, Account 94, Explore 90–91, 106 | Phone proof, devices and revocation, privacy, search clearing and deletion with fresh proof. Check cancellation and the 30-day restore window. Preview contact edits do not establish connected email change support. |
| `/account/verification`, `/account/verification/status` | Detail 11, Account 93 | Artist badge read from public identity. An unavailable profile is indeterminate. Applications and evidence are preview-only. M04 remains deferred. |
| `/account/platforms` | Platforms 26, 47–49, 51, Account 93–94 | Public streaming URLs and private YouTube grants are separate. Fresh proof, callback tab, focus refresh, primary channel and disconnect. SoundCloud consent is simulated. |
| `/account/studio` | Studio 114–115, 131, 43, 50, Platforms 47 | Artist catalogue, terms, draft creation, art upload and optional YouTube import preview. Verify drafts survive reload and failed uploads. |
| `/account/studio/[id]` | Studio 116–118, 120–123, 125–128, 69, 73, 43, 131 | Edit or delete draft, preview and confirm links, claim, prefer or remove versions, submit, withdraw, cancel schedule, archive and restore. Go owns revision, review and publication state. |
| `/account/analytics`, `/account/analytics/[id]` | Analytics 37–38, 40, 119, Studio 117, Campus 32 | Owner period and song reports, immediate export and download. Check suppression, expiry and wrong-owner denial. External counters cannot affect scoring. |
| `/account/notifications` | Inbox 84, 86–89 | Role-scoped pagination, counts, read toggle, open and mark all through the first-page boundary. Test stale links and role changes. |
| `/account/notifications/preferences` | Inbox 82–83 | Read and update private preferences. Test revision conflict, disabled channels and durable delivery separately. |
| `/account/cases` | Cases 10, 42, 78–79, 103, 132–133 | Owner report receipt, moderation history, response, dispute and appeal. Test deadline, duplicate response and another user's ID. Guest tips have no private tracker. 41 is the alternate appeal submission. |

### Staff workflows

Every page below shares Admin 179/178 (open/end staff session) and Access
14/21 for reauthentication. Permission names follow the [Go guard](../../apps/api/internal/staff/guard.go).
Role, scope, freshness and independent review are cumulative checks.

| Page | Web and operation IDs | Required role and workflow |
|---|---|---|
| `/staff`, `/staff/moderation`, `/staff/moderation/[id]`, `/staff/appeals` | Review 148–151 | moderator, rights, integrity or appeals according to queue. Filter, assign, inspect history, transition, request a response and decide. Appeals need an independent reviewer. |
| `/staff/admin` | Admin 153 | analyst or owner for dashboard counts. Other navigation targets enforce their own grants. |
| `/staff/roles`, `/staff/invitations` | Admin 177, 160–162, 143–144, 166 | owner or access_admin for catalogue, proposals, approval and revocation. A different administrator approves. The named account accepts its invitation without a pre-existing staff cookie. |
| `/staff/audit` | Admin 145 | auditor reads redacted history with pagination. Denials must leave audit records even when domain changes roll back. |
| `/staff/operations`, `/staff/operations/alerts`, `/staff/operations/incidents` | Operations 169–172, 163–165 | operator diagnostics, delivery retries, alert review, incident creation and update. Verify stale attempts and worker heartbeat. |
| `/staff/charts`, `/staff/charts/review` | Publish 152, 157–159, Charts 27 | publisher activates rules, prepares, reviews and publishes editions with independent approval. Check public visibility only after publication. |
| `/staff/ranking`, `/staff/ranking/integrity` | Ranking 173–176 | integrity queues simulations, loads runs and reviews decisions. Check worker completion, version and duplicate submissions. A simulation cannot publish. |
| `/staff/awards` | Awards 146–147, Medals 12, 141, Charts 27, Publish 157 | awards reviewer revokes with second approval or requests reconsideration. Edition corrections require publisher authority. |
| `/staff/submissions` | Music 180–184, Studio 131 | music reviewer inspects terms, pending artwork and revision, starts review and records a release decision. |
| `/staff/links` | Claims 167–168 | integrations reviewer evaluates competing recording claims and decides a link. Recheck owner and public visibility. |
| `/staff/editorial` | Editorial 154–156, Explore 134 | editor searches targets, proposes a pick and previews placement. A different editor approves. |
| `/staff/support` | Support 185 | support reads a masked record by account ID with an opaque case reference. Check exact scope, masking and audit record. |

Phase 19.19 adds `/staff/institutions` for missing campus requests, audited registration and retirement (186, 6, 7). Settings now consumes 64 and 129. The original counts above describe the Phase 19.1 snapshot.

## Integration boundary and credentials

```mermaid
flowchart LR
  B[Browser] -->|pages| W[Next.js]
  W -->|no CC_API_ORIGIN| F[Preview fixtures]
  W -->|configured server reads| G[Go API]
  B -. same origin /v1 required .-> E[HTTPS routing]
  E -. forward cookies and headers .-> G
  G --> D[(PostgreSQL)]
  J[Go worker] --> D
  G --> O[Configured storage and providers]
  J --> O
```

Solid lines show implemented code paths. Dotted lines are deployment
requirements to verify locally. Do not put a privileged API behind the
[restricted public reader](../../infrastructure/public-reader.sql).

- **Server reads.** [Charts](../../apps/web/src/services/charts.ts) and
  [discovery](../../apps/web/src/services/discovery.ts) target /v1 on
  CC_API_ORIGIN, reject redirects and use no-store. Public requests omit
  browser credentials. Following forwards only the access cookie over
  HTTPS or loopback. A missing configuration selects sample mode. A failing
  configured API must never silently switch to samples.
- **Browser requests.** [Account transport](../../apps/web/src/services/account.ts)
  uses same-origin /v1, credentials and no-store. Setting CC_API_ORIGIN
  alone does not proxy the browser. Serve Next and /v1 on one HTTPS origin,
  preserve multiple Set-Cookie headers, callback paths, binary responses,
  method and query, and bypass intermediary caching for private responses.
  No cross-origin credential workaround is assumed.
- **Cookie key.** A = `__Host-cc-access`, R = `__Host-cc-refresh`,
  S = `__Host-cc-staff`, G = `__Host-cc-google`. Google callback needs
  state and the original session for linking. YouTube callback needs A.
  Challenge and verification may require A depending on purpose. Continuation
  requires a server-issued proof. Verify five-minute expiry, five wrong
  attempts, second factor and device limits. A public security declaration
  does not remove proof or payload checks.
- **Owner state.** currentAccount first reads the fan profile, then tries
  artist. Without profiles.fan, an artist-only setup can fail before the
  artist lookup. A missing artist response can also mean a disabled route.
  Refresh after a 401 is scoped to this fan read and uses Web Locks to
  serialize cookie rotation. Other callers have no general refresh guarantee.
  Never replay a write blindly on an ambiguous timeout.
- **Mutations.** Send `X-CC-Request: 1` on every write. The
  [identity guard](../../apps/api/internal/identity/owner.go) rejects cross-site
  writes. Use fresh proof for sensitive changes. Include current owner or
  revision versions where required. Handle empty 204 and deletion 202,
  proof-bearing device-limit 409, ordinary conflicts, 401, 403, 404, 422,
  429 and service failures separately.
- **Staff.** Follow [M15 bootstrap](../modules/staff.md) with verified
  synthetic accounts and confirmed factors. A+S and a live scoped grant
  are required except session creation and invitation acceptance (A).
  Require a live authenticator step within five minutes for privileged
  writes except logout. Test 15-minute idle and eight-hour absolute expiry.
  Send X-CC-Reason on business mutations and support lookup, never contact
  data or evidence. X-CC-Approval carries the second review ID for suspension
  or award revocation. Ending staff access must preserve ordinary access.

### Additional action checks

Route registration is only the first check. In particular, test these
combinations before enabling controls in the web client.

- **Identity.** Use identity.email for email login and identity.signup
  for new accounts. Add identity.sessions for session challenges,
  identity.phone for phone setup, identity.google for Google and
  identity.recovery for recovery. Verify delivery, the configured sink and
  worker separately. See [challenge dispatch](../../apps/api/internal/identity/challenge.go).
- **Providers.** Enable integrations.profile_links and the corresponding
  provider for public profile URLs. Check integrations.youtube and consent
  independently of integrations.account_connections, imports and sync.
  See [M06](../modules/integrations.md).
- **Engagement.** The Library group can expose the route with only one
  relation enabled. Probe each supported action and target type independently.
  Follow, favourite, like and save are different grants of functionality.
- **Intake.** With moderation.escalation alone, 133 accepts safety intake
  while ordinary categories require moderation.reports. Check evidence and
  rights flags with synthetic cases.
- **Staff.** staff.approvals is also checked inside the guard for 152,
  156 and 159 and for second-review confirmation on 5 and 147. A registered
  operation can therefore still be denied when this switch is off.

## Integration gaps and release decisions

Priorities below are proposed sequencing, not new product requirements.
The 48 Gap rows include alternative interfaces and optional features.
Each needs a scope decision before it can be classified as a defect.

| Priority | Evidence and impact | Proposed owner and acceptance check |
|---|---|---|
| P0 | No end-to-end proof of the HTTPS split above. The Phase 17 reader cannot power account writes. | Platform and API. Use disposable PostgreSQL through migration 032, correct service roles, a worker, private test storage and a delivery sink. Verify 2–3, 23, then an actual sign-up, reload, refresh and logout through the browser. Stop on credential leakage or any preview fallback. |
| P0 | No web consumer found for 23. The UI primarily selects by environment and handles failures after requests. A disabled route and a missing record can both return 404. | Web. Bind optional actions to public capabilities, retain server authorization, show unavailable states and test empty, partial, unavailable and re-enabled capability responses. Do not derive staff permissions from public flags. |
| P0 | 56–58 have no enrollment UI. Staff bootstrap needs verified accounts with confirmed factors. Refresh is limited to one account-loading path. | Identity and staff. Provide a supported enrollment path or documented provisioning procedure before staff testing. Exercise expired access with valid and revoked refresh, two tabs, no Web Locks, reauth, denied scope and two independent reviewers. |
| P0 | The web reads history (62) but no dedicated activity write (36) was identified. Client navigation and outbound links alone do not prove first-party events. | Engagement and ranking. Trace an eligible view and outbound click through persistence, consent, deduplication, history and analytics. Verify the ranking input separately under existing policy. Provider statistics must never increase rank. |
| Resolved in [19.28](phase-19-28.md) | Guest intake (133) requires the shared write header. All operations have unique IDs. | Check unmarked denial, anonymous retry and safe error correlation in the moderation dialog. |
| P1 | Governance actions 4–9 have no dedicated admin client. The existing case review does not cover institution registration, media approval or direct artist moderation. | Staff and profiles. Confirm the authorized operational path before accepting uploads or directory changes. Verify moderator versus institutions roles, pending media isolation and dual approval for suspension. |
| P1 | 60, 64, 76, 92, 96, 110, 129 cover Google unlink, institution requests, cancelled uploads, artist deactivation/reactivation, security history and transfers. Connected contact controls differ from preview. | Account. Decide which self-service actions ship. Verify actual proof, cleanup, transfer cooldown, shared profile version and lifecycle behaviour. Keep artist deactivation separate from account deletion. |
| P1 | 80–81 lack a collaborator invitation flow. 70–72, 74 and 124 lack dedicated provider-stat controls. A connected YouTube account does not imply analytics consent. | Music and integrations. Test invitation acceptance or decline, consent withdrawal, unavailable provider and manual refresh limits. Confirm scheduled publication and approval with the worker. Limit provider scope to supported connections. |
| P1 | 1, 28, 30, 130, 135–138, 140 cover handle resolution, public counters, genre reads, public media, suggestions, share destinations/cards and song search/artwork. Local sharing and combined search are separate paths. | Public web. Decide canonical handle routing outside /v1, validate artwork and share links, and check that disabled discovery sections and erased entities expose no private data. |
| P1 | 53–55, 61, 63, 66, 102, 105 and 109 cover dismissals, history deletion, alternate removal, recommendations, search selection and individual search removal. The [combined 19.26 and 19.27 checks](phase-19-26-27.md) cover count snapshots (85), polling recovery and followed releases (102). | Discovery and inbox. Verify privacy changes across reloads, explicitly choose removal and recommendation semantics, and assess polling versus event delivery. Test role changes and recovery after disconnect. |
| Scope | 13 and 34 are specialized reporting paths alongside common intake. 99 is an owner ranking breakdown. 41 duplicates the appeal entry point. No M04 application contract exists. | Product and trust. Confirm common intake preserves the reported subject and rights evidence. Decide whether the breakdown is needed. Keep one appeal submission per decision. Do not collect verification evidence while M04 is deferred. |
| Scope | [Export download](../../apps/web/src/features/analytics/export.ts) expects ready immediately, matching [Go](../../apps/api/internal/analytics/routes.go). The status read 39 is unused. | Analytics. Test expired downloads. Agree on status handling before introducing any asynchronous export state. |

## Proposed integration sequence

1. **Environment and identity.** Start from [backend setup](../backend.md)
   and [identity](../modules/identity.md). Verify disabled mode before
   enabling only the journey's flags. Match API and worker configuration.
   Use synthetic fixtures and isolated credentials. Record commit, migration
   level, capability set, role, safe request ID and resulting status.
2. **Public and private round trip.** Seed an active campus, artist, release
   and published edition. Read as guest, register a fan, follow, save,
   refresh, sign out and sign in as another user. Confirm persisted state,
   pagination and offline isolation. Repeat with a missing optional switch.
3. **Artist and staff handoff.** Create an artist and draft, upload art,
   submit, independently review, release and verify public links. Exercise
   a competing claim, report and appeal. Confirm denied and stale actions
   leave business state unchanged and produce the expected audit trail.
4. **Background work.** Rehearse worker outage and resume, duplicate events,
   private simulation, independent publication, awards, inbox delivery and
   analytics exports. Verify stable counts and no early publication. Check
   email, phone and provider callbacks with approved test destinations only.
5. **Release review.** Resolve P0 items and record inclusion or exclusion
   decisions for P1. Re-run [browser checks](phase-18.md), contract and
   database tests against the same revision. Record actual results separately
   from the audit. No live environment, production credential or external
   provider was exercised here.

## Evidence and maintenance

The inventory compares App Router pages and source call sites, including
dynamic path builders, with [OpenAPI](../../contracts/openapi.yaml) and the
[Go router](../../apps/api/internal/app/server.go). Consumer assignments
are manual. They do not certify every payload, error schema, parameter,
runtime switch combination or permission. Review both tables whenever a
route changes. The register records a minimum observed registration set,
not an exhaustive truth table.

Run the [local audit check](phase-19-1-check.ps1) from the repository root
with PowerShell 7 and Go 1.25. It uses a temporary Go test overlay, reads
only local source and builds Chi routers without opening a database
connection. The existing TestContract checks both directions against
OpenAPI. The overlay checks the documented page, route and switch inventory
and probes empty, individual, all-minus-one and documented minimum flag sets.

Phase 19.20 adds `/staff/media` (8, 9, 187), owner uploads (76, 188) and published images (130, 140).

Phase 19.21 connects `/staff/artists` to artist administration (4, 5).

Phase 19.22 connects the studio invitation inbox and credit decisions (80, 81) to registered collaborators.

Phase 19.23 connects the studio to per-video statistics, consent withdrawal, manual refresh and the song provider report (70–72, 74, 124).

Phase 19.24 resolves public artist handles and connects public counters, share destinations and PNG cards (1, 28, 136, 137).

Phase 19.25 covers dismissal reset, undo, recent search removal, single activity removal and selected library removal (53–55, 61, 63, 66, 105, 109 and 135).

[Phase 19.29](phase-19-29.md) rechecks the current operation IDs and Web
column and records HTTP observations independently of the original gap counts.
