# Phase 19.1 API and capability register

22 December 2026 · source snapshot `2cbf658` · [Workflow audit and decisions](phase-19-1.md)

## Reading the register

Each ID identifies one method and path in this snapshot. See the
[Phase 19.29 audit](phase-19-29.md) for measured HTTP coverage. The Web column
names the consuming workflow in the audit. Gap means no dedicated call found
in the Next.js source. Ops is infrastructure. Alias is a second API path
for an existing action. Browser callbacks, downloads and image URLs count
as consumers. A consumer does not prove successful integration.

The [OpenAPI contract](../../contracts/openapi.yaml) owns schemas, required
fields, pagination, limits, errors and security. The operation column uses
its unique operationId. Cookie codes are A for access, S
for staff session, G for Google state, R for refresh and – for no cookie
required by the specification. Plus means both and slash means alternatives.
See the audit for proofs, eligibility and the guest write exception.

Inputs list query names and parameter references beyond the path. Mutation,
StaffReason and StaffApproval are headers. The last column shows request
body → explicitly listed responses, excluding default errors. Inline types
and repeated formats are abbreviated. Look up each exact method and path
before implementing a client.

### Route registration

Lowercase names are literal CC_MODULES values. Plus requires all terms.
Always means registered even for an empty set. The groups below take **any**
member. Registration alone does not authorize a call. Domain handlers can
still check action, role, provider and other flags. In particular, staff
and admin operations require staff.access at use time even when their
domain switch alone registers the path.

| Group | Any enabled member |
|---|---|
| Identity | See Identity column below |
| Edition | charts.current, charts.history |
| Counters | engagement.artist_follows, engagement.artist_likes, engagement.song_likes |
| Discovery | discovery.institutions, discovery.search, discovery.suggestions, discovery.genres, discovery.releases, discovery.rising, discovery.emerging, discovery.editorial, discovery.trends |
| Activity | engagement.shares, engagement.views, engagement.outbound_clicks, engagement.history |
| Library | engagement.artist_follows, engagement.institution_follows, engagement.genre_follows, engagement.artist_likes, engagement.song_likes, engagement.saves, engagement.favourites, engagement.blocks, engagement.mutes |
| Disconnect | Identity or integrations.analytics |
| Preferences | discovery.recommendations, discovery.history, discovery.trends, engagement.artist_follows, engagement.institution_follows, engagement.genre_follows, engagement.artist_likes, engagement.song_likes, engagement.saves, engagement.favourites, engagement.shares, engagement.views, engagement.outbound_clicks, engagement.history, engagement.recap, engagement.blocks, engagement.mutes, engagement.recommendations |
| Terms | music.public, music.drafts, music.review |
| Guest | moderation.reports, moderation.escalation |

## Operations

| ID | Method and path | Web | Operation | Cookies | Registration | Inputs | Body → response |
|---|---|---|---|---|---|---|---|
| 1 | `GET /@{name}` | Public | resolveUsername | – | profiles.artist | – | – → 200 ArtistPublic, 307 |
| 2 | `GET /health/live` | Ops | liveness | – | Always | – | – → 204, 500 InternalError |
| 3 | `GET /health/ready` | Ops | readiness | – | Always | – | – → 204, 503 Error |
| 4 | `GET /v1/admin/artists/{id}` | Artist administration | getModerationState | A+S | profiles.artist | – | – → 200 object |
| 5 | `PATCH /v1/admin/artists/{id}` | Artist administration | moderateArtist | A+S | profiles.artist | Mutation, StaffReason, StaffApproval | Decision → 202 StaffPending, 204 |
| 6 | `POST /v1/admin/institutions` | Institutions | registerInstitution | A+S | institutions.membership | Mutation, StaffReason | RegisterInstitution → 201 Identifier |
| 7 | `DELETE /v1/admin/institutions/{id}` | Institutions | retireInstitution | A+S | institutions.membership | Mutation, StaffReason | – → 204 |
| 8 | `GET /v1/admin/media/{id}` | Media | readAdminMedia | A+S | profiles.media | – | – → 200 image/jpeg |
| 9 | `POST /v1/admin/media/{id}/approve` | Media | approveMedia | A+S | profiles.media | Mutation, StaffReason | – → 204 |
| 10 | `POST /v1/appeals` | Cases | submitAppeal | A | moderation.appeals | Mutation | CaseAppeal → 201 CaseReceipt |
| 11 | `GET /v1/artists/{id}` | Detail | getArtist | – | profiles.artist | – | – → 200 ArtistPublic |
| 12 | `GET /v1/artists/{id}/badges` | Medals | readArtistAwards | – | badges.collections | offset, cadence, year, institution | – → 200 BadgeTimeline |
| 13 | `POST /v1/artists/{id}/reports` | Gap | reportProfile | A | profiles.artist | Mutation | Report → 202 |
| 14 | `POST /v1/auth/challenges` | Access | requestChallenge | –/A | Identity | Mutation | ChallengeRequest → 202 Challenge |
| 15 | `POST /v1/auth/continue` | Access | continueLogin | – | Identity | Mutation | Continuation → 200 Signed, 409 Conflict |
| 16 | `POST /v1/auth/google` | Access | startGoogle | –/A | identity.google | Mutation | GoogleStart → 200 GoogleURL |
| 17 | `GET /v1/auth/google/callback` | Access | finishGoogle | G/A+G | identity.google | state, code | – → 200 Signed, 202 Factor, 204 Empty, 409 Conflict |
| 18 | `POST /v1/auth/logout` | Access | logout | A | Identity | Mutation | – → 204 Empty |
| 19 | `POST /v1/auth/recovery` | Access | startRecovery | – | identity.recovery | Mutation | Recovery → 202 RecoveryStarted |
| 20 | `POST /v1/auth/refresh` | Access | rotateSession | R | Identity | Mutation | – → 200 Signed |
| 21 | `POST /v1/auth/verify` | Access | verifyChallenge | –/A | Identity | Mutation | Verification → 200 Signed, 202 Next, 204 Empty, 409 Conflict |
| 22 | `GET /v1/badges` | Medals | listBadgeDefinitions | – | badges.catalogue | – | – → 200 array, 404 Error, 429 Error, 500 InternalError, 503 Error |
| 23 | `GET /v1/capabilities` | Access | listPublicCapabilities | – | Always | – | – → 200 object, 500 InternalError |
| 24 | `GET /v1/charts` | Charts | listCurrentCharts | – | charts.current | offset | – → 200 ChartPage |
| 25 | `GET /v1/charts/{id}/editions` | Charts | listChartArchive | – | charts.history | offset | – → 200 ChartPage |
| 26 | `GET /v1/connections/youtube/callback` | Platforms | youtubeCallback | A | integrations.account_connections | state, code, error | – → 200 ConnectionID |
| 27 | `GET /v1/editions/{id}` | Charts | readChartEdition | – | Edition | – | – → 200 ChartDetail |
| 28 | `GET /v1/engagement/{type}/{id}` | Public | publicEngagement | – | Counters | – | – → 200 PublicEngagement |
| 29 | `GET /v1/explore` | Explore | exploreCatalogue | – | Discovery | institution, clean | – → 200 ExplorePage |
| 30 | `GET /v1/genres/{id}` | Gap | genreDiscovery | – | discovery.genres | institution, clean | – → 200 ExplorePage |
| 31 | `GET /v1/institutions` | Campus | searchInstitutions | – | institutions.directory | q, cursor | – → 200 Directory |
| 32 | `GET /v1/institutions/{id}` | Campus | getInstitution | – | institutions.directory | – | – → 200 Institution |
| 33 | `GET /v1/institutions/{id}/highlights` | Campus | institutionHighlights | – | discovery.institutions | clean | – → 200 ExplorePage |
| 34 | `POST /v1/links/{id}/reports` | Gap | reportLink | A | integrations.song_links + music.public | Mutation | LinkReport → 204 |
| 35 | `DELETE /v1/me` | Access | requestDeletion | A | Identity | Mutation | – → 202 |
| 36 | `POST /v1/me/activity` | Detail | recordActivity | A | Activity | Mutation | FanActivity → 204 |
| 37 | `GET /v1/me/analytics` | Analytics | readArtistAnalytics | A | analytics.reports | period | – → 200 ArtistReport |
| 38 | `POST /v1/me/analytics/exports` | Analytics | createAnalyticsExport | A | analytics.export | Mutation | object → 201 ReportJob |
| 39 | `GET /v1/me/analytics/exports/{job}` | Gap | readAnalyticsExport | A | analytics.export | – | – → 200 ReportJob |
| 40 | `GET /v1/me/analytics/exports/{job}/download` | Analytics | downloadAnalyticsExport | A | analytics.export | – | – → 200 text/csv |
| 41 | `POST /v1/me/appeals` | Alias | submitMyAppeal | A | moderation.appeals | Mutation | CaseAppeal → 201 CaseReceipt |
| 42 | `GET /v1/me/appeals/{id}` | Cases | readAppeal | A | Identity | – | – → 200 AppealStatus |
| 43 | `POST /v1/me/artwork` | Studio | uploadSongArtwork | A | music.drafts + music.artwork | Mutation | image/jpeg/image/png/image/webp → 201 MusicID |
| 44 | `GET /v1/me/badges` | Account | readMyAwards | A | badges.collections | offset, cadence, year, institution | – → 200 BadgeTimeline |
| 45 | `PUT /v1/me/badges/pins/{slot}` | Account | pinArtistAward | A | badges.collections | Mutation | BadgePin → 204 |
| 46 | `GET /v1/me/badges/progress` | Account | readFanProgress | A | badges.collections | – | – → 200 BadgeProgress |
| 47 | `GET /v1/me/connections` | Platforms | listConnections | A | Identity | – | – → 200 array |
| 48 | `DELETE /v1/me/connections/youtube` | Platforms | disconnectYouTube | A | Identity | Mutation | ConnectionID → 204 |
| 49 | `POST /v1/me/connections/youtube` | Platforms | connectYouTube | A | integrations.account_connections | Mutation | ChooseChannel → 200 AuthorizationURL |
| 50 | `POST /v1/me/connections/youtube/preview` | Studio | importSuggestion | A | integrations.imports | Mutation | VideoLookup → 200 VideoSuggestion |
| 51 | `POST /v1/me/connections/youtube/primary` | Platforms | primaryChannel | A | integrations.account_connections | Mutation | ConnectionID → 204 |
| 52 | `GET /v1/me/discovery` | Explore | discoverArtists | A | discovery.recommendations | institution | – → 200 array |
| 53 | `DELETE /v1/me/dismissals` | Explore | resetDismissals | A | discovery.recommendations | Mutation | – → 204 |
| 54 | `POST /v1/me/dismissals` | Explore | dismissArtist | A | discovery.recommendations | Mutation | DiscoveryID → 204 |
| 55 | `DELETE /v1/me/dismissals/{id}` | Explore | undoDismissal | A | discovery.recommendations | Mutation | – → 204 |
| 56 | `DELETE /v1/me/factor` | Gap | disableFactor | A | Identity | Mutation | – → 204 Empty |
| 57 | `POST /v1/me/factor` | Account | startFactor | A | Identity | Mutation | – → 200 Setup |
| 58 | `POST /v1/me/factor/confirm` | Account | confirmFactor | A | Identity | Mutation | Confirmation → 200 Backups |
| 59 | `GET /v1/me/following` | Explore | followingReleases | A | discovery.following | – | – → 200 array |
| 60 | `DELETE /v1/me/google` | Gap | unlinkGoogle | A | Identity | Mutation | – → 204 Empty |
| 61 | `DELETE /v1/me/history/{action}` | Account | clearHistory | A | engagement.history | Mutation | – → 204 |
| 62 | `GET /v1/me/history/{action}` | Account | listHistory | A | engagement.history | – | – → 200 array |
| 63 | `DELETE /v1/me/history/{action}/{id}` | Account | deleteHistoryItem | A | engagement.history | Mutation | – → 204 |
| 64 | `POST /v1/me/institution-requests` | Institutions | requestInstitution | A | institutions.membership | Mutation | MissingInstitution → 202 |
| 65 | `GET /v1/me/library` | Library | getLibrary | A | Library | action, type, q, institution, artist, genre, sort, availability, cursor | – → 200 LibraryPage |
| 66 | `POST /v1/me/library/remove` | Account | removeSelection | A | Library | Mutation | LibraryRemoval → 204 |
| 67 | `DELETE /v1/me/library/{action}/{type}/{id}` | Library | removeFromLibrary | A | Library | Mutation | – → 204 |
| 68 | `PUT /v1/me/library/{action}/{type}/{id}` | Library | addToLibrary | A | Library | Mutation | – → 204 |
| 69 | `DELETE /v1/me/links/{id}` | Studio | removeLink | A | integrations.song_links | Mutation | ExpectedVersion → 204 |
| 70 | `DELETE /v1/me/links/{id}/analytics` | Studio | removeVideoStats | A | Disconnect | Mutation | – → 204 |
| 71 | `GET /v1/me/links/{id}/analytics` | Studio | videoStats | A | integrations.analytics | – | – → 200 VideoStats |
| 72 | `POST /v1/me/links/{id}/analytics` | Studio | authorizeVideoStats | A | integrations.analytics | Mutation | ConnectionID → 204 |
| 73 | `POST /v1/me/links/{id}/prefer` | Studio | preferLink | A | integrations.song_links | Mutation | ExpectedVersion → 204 |
| 74 | `POST /v1/me/links/{id}/refresh` | Studio | refreshStats | A | integrations.manual_refresh | Mutation | – → 204 |
| 75 | `POST /v1/me/media` | Account | uploadMedia | A | profiles.media | Mutation, kind | image/jpeg/image/png/image/webp → 201 Identifier |
| 76 | `DELETE /v1/me/media/{id}` | Media | cancelMedia | A | profiles.media | Mutation | – → 204 |
| 77 | `GET /v1/me/media/{id}` | Account | previewMedia | A | profiles.media | – | – → 200 image/jpeg |
| 78 | `GET /v1/me/moderation` | Cases | listModerationNotices | A | Identity | – | – → 200 PartyCases |
| 79 | `POST /v1/me/moderation/{id}/responses` | Cases | respondToModeration | A | Identity | Mutation | CaseResponse → 204 |
| 80 | `GET /v1/me/music-invitations` | Studio | musicInvitations | A | music.drafts | offset | – → 200 array |
| 81 | `POST /v1/me/music-invitations/{id}` | Studio | answerCredit | A | music.drafts | Mutation | AnswerCredit → 200 SongChange |
| 82 | `GET /v1/me/notification-preferences` | Inbox | readNotificationPreferences | A | notifications.preferences | – | – → 200 NoticeSettings |
| 83 | `PATCH /v1/me/notification-preferences` | Inbox | editNotificationPreferences | A | notifications.preferences | Mutation | NoticeEdit → 200 NoticeSettings |
| 84 | `GET /v1/me/notifications` | Inbox | listNotifications | A | notifications.inbox | role, unread, archived, limit, topic, cursor | – → 200 NoticePage |
| 85 | `GET /v1/me/notifications/events` | Inbox | notificationEvents | A | notifications.inbox | role | – → 200 text/event-stream |
| 86 | `POST /v1/me/notifications/read-all` | Inbox | readAllNotifications | A | notifications.inbox | Mutation | NoticeCutoff → 204 |
| 87 | `GET /v1/me/notifications/unread-count` | Inbox | notificationCounts | A | notifications.inbox | role | – → 200 NoticeCounts |
| 88 | `PATCH /v1/me/notifications/{id}` | Inbox | changeNotification | A | notifications.inbox | Mutation | NoticeChange → 204 |
| 89 | `POST /v1/me/notifications/{id}/open` | Inbox | openNotification | A | notifications.inbox | role, Mutation | – → 200 NoticeDestination |
| 90 | `GET /v1/me/preferences` | Explore | readFanPreferences | A | Preferences | – | – → 200 FanPreferences |
| 91 | `PATCH /v1/me/preferences` | Explore | editFanPreferences | A | Preferences | Mutation | FanPreferencePatch → 200 FanPreferences |
| 92 | `DELETE /v1/me/profiles/artist` | Account | deactivateArtist | A | profiles.artist | Mutation | – → 204 |
| 93 | `GET /v1/me/profiles/artist` | Account | getArtistOwner | A | profiles.artist | – | – → 200 ArtistOwner |
| 94 | `PATCH /v1/me/profiles/artist` | Account | editArtist | A | profiles.artist | Mutation | ArtistEdit → 200 ArtistOwner |
| 95 | `POST /v1/me/profiles/artist` | Account | createArtist | A | profiles.artist + institutions.membership | Mutation | ArtistCreate → 201 ArtistOwner |
| 96 | `POST /v1/me/profiles/artist/reactivate` | Account | reactivateArtist | A | profiles.artist | Mutation | – → 204 |
| 97 | `GET /v1/me/profiles/fan` | Account | getFan | A | profiles.fan | – | – → 200 Fan |
| 98 | `PATCH /v1/me/profiles/fan` | Account | editFan | A | profiles.fan | Mutation | FanEdit → 200 Fan |
| 99 | `GET /v1/me/ranking-runs/{id}` | Gap | myRankingBreakdown | A | ranking.preview | – | – → 200 OwnRanking |
| 100 | `GET /v1/me/recaps/{year}` | Account | getFanRecap | A | engagement.recap | – | – → 200 FanRecap |
| 101 | `GET /v1/me/recaps/{year}/card` | Account | downloadRecap | A | engagement.recap | format, style | – → 200 image/png |
| 102 | `GET /v1/me/recommendations` | Explore | followedReleases | A | engagement.recommendations + music.public | – | – → 200 array |
| 103 | `GET /v1/me/reports/{id}` | Cases | readReport | A | Identity | – | – → 200 ReportStatus |
| 104 | `POST /v1/me/restore` | Access | restoreAccount | A | Identity | Mutation | – → 204 |
| 105 | `POST /v1/me/search-selections` | Explore | recordSelection | A | discovery.trends | Mutation | DiscoveryTarget → 204 |
| 106 | `DELETE /v1/me/searches` | Explore | clearSearches | A | discovery.history | Mutation | – → 204 |
| 107 | `GET /v1/me/searches` | Explore | recentSearches | A | discovery.history | – | – → 200 array |
| 108 | `POST /v1/me/searches` | Explore | saveSearch | A | discovery.history | Mutation | SubmittedQuery → 204 |
| 109 | `DELETE /v1/me/searches/{id}` | Explore | removeSearch | A | discovery.history | Mutation | – → 204 |
| 110 | `GET /v1/me/security` | Gap | securityHistory | A | Identity | cursor | – → 200 History |
| 111 | `DELETE /v1/me/sessions` | Access | logoutEverywhere | A | Identity | Mutation | – → 204 Empty |
| 112 | `GET /v1/me/sessions` | Access | listSessions | A | Identity | – | – → 200 Devices |
| 113 | `DELETE /v1/me/sessions/{id}` | Access | revokeDevice | A | Identity | Mutation | – → 204 Empty |
| 114 | `GET /v1/me/songs` | Studio | listMySongs | A | music.drafts | offset | – → 200 array |
| 115 | `POST /v1/me/songs` | Studio | createSong | A | music.drafts | Mutation | CreateSong → 200 SongVersion, 201 SongVersion |
| 116 | `DELETE /v1/me/songs/{id}` | Studio | deleteDraft | A | music.drafts | Mutation | ExpectedVersion → 204 |
| 117 | `GET /v1/me/songs/{id}` | Studio | getMySong | A | music.drafts | – | – → 200 SongDetail |
| 118 | `PATCH /v1/me/songs/{id}` | Studio | reviseSong | A | music.drafts | Mutation | ReviseSong → 200 SongChange |
| 119 | `GET /v1/me/songs/{id}/analytics` | Analytics | readSongAnalytics | A | analytics.songs | period | – → 200 ArtistReport |
| 120 | `POST /v1/me/songs/{id}/archive` | Studio | archiveSong | A | music.drafts | Mutation | ExpectedVersion → 200 SongChange |
| 121 | `GET /v1/me/songs/{id}/links` | Studio | mySongLinks | A | integrations.song_links | offset | – → 200 array |
| 122 | `POST /v1/me/songs/{id}/links` | Studio | confirmLink | A | integrations.song_links | Mutation | DeclareLink → 204 |
| 123 | `POST /v1/me/songs/{id}/links/preview` | Studio | previewLink | A | integrations.song_links | Mutation | PasteLink → 201 LinkPreview |
| 124 | `GET /v1/me/songs/{id}/provider-stats` | Studio | readSongProviderStats | A | analytics.providers | – | – → 200 ProviderReport |
| 125 | `POST /v1/me/songs/{id}/restore` | Studio | restoreSong | A | music.drafts | Mutation | ExpectedVersion → 200 SongChange |
| 126 | `POST /v1/me/songs/{id}/submit` | Studio | submitSong | A | music.submissions | Mutation | SubmitSong → 200 SongChange |
| 127 | `POST /v1/me/submissions/{id}/cancel` | Studio | cancelSchedule | A | music.scheduling | Mutation | ExpectedVersion → 200 SongChange |
| 128 | `POST /v1/me/submissions/{id}/withdraw` | Studio | withdrawSong | A | music.submissions | Mutation | ExpectedVersion → 200 SongChange |
| 129 | `POST /v1/me/transfers` | Institutions | transferArtist | A | institutions.membership | Mutation | Transfer → 200 Version |
| 130 | `GET /v1/media/{id}` | Media | getPublishedMedia | – | profiles.artist + profiles.media | – | – → 200 image/jpeg |
| 131 | `GET /v1/music/terms` | Studio | musicTerms | – | Terms | – | – → 200 array |
| 132 | `POST /v1/reports` | Cases | submitReport | A | moderation.reports | Mutation | Complaint → 201 CaseReceipt |
| 133 | `POST /v1/reports/guest` | Cases | submitGuestReport | – | Guest | Mutation | GuestComplaint → 201 CaseReceipt |
| 134 | `GET /v1/search` | Explore | searchCatalogue | – | discovery.search | q, type, institution, genre, language, period, clean, sort, limit, cursor | – → 200 SearchPage |
| 135 | `GET /v1/search/suggestions` | Explore | suggestCatalogue | – | discovery.suggestions | q, type, institution, genre, language, period, clean, sort, limit, cursor | – → 200 SearchPage |
| 136 | `GET /v1/share/{type}/{id}` | Public | shareTarget | – | engagement.shares | – | – → 200 ShareTarget |
| 137 | `GET /v1/share/{type}/{id}/card` | Public | downloadShareCard | – | engagement.shares | format, style | – → 200 image/png |
| 138 | `GET /v1/songs` | Gap | searchSongs | – | music.public | offset, q, campus, explicit | – → 200 array |
| 139 | `GET /v1/songs/{id}` | Detail | getSong | – | music.public | – | – → 200 PublicSong |
| 140 | `GET /v1/songs/{id}/artwork` | Media | getSongArt | – | music.public + music.artwork | size | – → 200 image/jpeg |
| 141 | `GET /v1/songs/{id}/badges` | Medals | readSongAwards | – | badges.collections | offset, cadence, year, institution | – → 200 BadgeTimeline |
| 142 | `GET /v1/songs/{id}/links` | Detail | listListeningLinks | – | integrations.song_links + music.public | provider | – → 200 array |
| 143 | `GET /v1/staff/approvals` | Admin | listStaffApprovals | A+S | staff.access + staff.approvals | before | – → 200 StaffPage |
| 144 | `POST /v1/staff/approvals/{id}` | Admin | resolveStaffApproval | A+S | staff.access + staff.roles + staff.approvals | Mutation, StaffReason | – → 200 StaffResult |
| 145 | `GET /v1/staff/audit` | Admin | listStaffAudit | A+S | staff.access + staff.audit.read | before | – → 200 StaffPage |
| 146 | `POST /v1/staff/awards/{id}/reconsider` | Awards | reconsiderAward | A+S | badges.review | Mutation, StaffReason | BadgeReview → 204 |
| 147 | `POST /v1/staff/awards/{id}/revoke` | Awards | revokeAward | A+S | badges.review | Mutation, StaffReason, StaffApproval | BadgeReview → 202 StaffPending, 204 |
| 148 | `GET /v1/staff/cases` | Review | listStaffCases | A+S | moderation.review | – | – → 200 CaseQueue |
| 149 | `GET /v1/staff/cases/{id}` | Review | readStaffCase | A+S | moderation.review | – | – → 200 CaseDetail |
| 150 | `POST /v1/staff/cases/{id}/decisions` | Review | decideStaffCase | A+S | moderation.review | Mutation, StaffReason | CaseDecision → 200 CaseUpdate |
| 151 | `POST /v1/staff/cases/{id}/transitions` | Review | transitionStaffCase | A+S | moderation.review | Mutation, StaffReason | CaseTransition → 200 CaseUpdate |
| 152 | `POST /v1/staff/chart-activations` | Publish | activateChartRules | A+S | charts.publish + ranking.compute | Mutation, StaffReason | ChartActivation → 201 ChartEffective |
| 153 | `GET /v1/staff/dashboard` | Admin | readStaffDashboard | A+S | staff.access + staff.dashboards | – | – → 200 StaffDashboard |
| 154 | `POST /v1/staff/discovery-picks` | Editorial | proposePick | A+S | discovery.editorial | Mutation, StaffReason | PickInput → 201 DiscoveryID |
| 155 | `GET /v1/staff/discovery-picks/{id}` | Editorial | previewPick | A+S | discovery.editorial | – | – → 200 PickPreview |
| 156 | `POST /v1/staff/discovery-picks/{id}/approve` | Editorial | approvePick | A+S | discovery.editorial | Mutation, StaffReason | – → 204 |
| 157 | `POST /v1/staff/editions` | Publish | prepareChartEdition | A+S | charts.publish + ranking.compute | Mutation, StaffReason | ChartDraft → 200 ChartProposal |
| 158 | `GET /v1/staff/editions/{id}` | Publish | reviewChartEdition | A+S | charts.publish + ranking.compute | – | – → 200 ChartProposal |
| 159 | `POST /v1/staff/editions/{id}/publish` | Publish | publishChartEdition | A+S | charts.publish + ranking.compute | Mutation, StaffReason | ChartApproval → 200 ChartReceipt, 201 ChartReceipt |
| 160 | `GET /v1/staff/grants` | Admin | listStaffGrants | A+S | staff.access + staff.roles | before | – → 200 StaffPage |
| 161 | `POST /v1/staff/grants` | Admin | createStaffGrant | A+S | staff.access + staff.roles + staff.approvals | Mutation, StaffReason | StaffGrant → 201 StaffResult |
| 162 | `DELETE /v1/staff/grants/{id}` | Admin | revokeStaffGrant | A+S | staff.access + staff.roles | Mutation, StaffReason | – → 204 |
| 163 | `GET /v1/staff/incidents` | Operations | listStaffIncidents | A+S | staff.access + staff.operations | before | – → 200 StaffPage |
| 164 | `POST /v1/staff/incidents` | Operations | createStaffIncident | A+S | staff.access + staff.operations | Mutation, StaffReason | IncidentInput → 200 StaffResult |
| 165 | `PATCH /v1/staff/incidents/{id}` | Operations | updateStaffIncident | A+S | staff.access + staff.operations | Mutation, StaffReason | IncidentInput → 200 StaffResult |
| 166 | `POST /v1/staff/invitations/{id}/accept` | Admin | acceptStaffInvitation | A | staff.access + staff.roles + staff.approvals | Mutation, StaffReason | – → 201 StaffResult |
| 167 | `GET /v1/staff/links` | Claims | listClaims | A+S | integrations.ownership_review | offset | – → 200 array |
| 168 | `POST /v1/staff/links/{id}/decisions` | Claims | reviewClaim | A+S | integrations.ownership_review | Mutation, StaffReason | ClaimDecision → 204 |
| 169 | `GET /v1/staff/operations` | Operations | readStaffOperations | A+S | staff.access + staff.operations | – | – → 200 StaffOperations |
| 170 | `GET /v1/staff/operations/alerts` | Operations | listStaffAlerts | A+S | staff.access + staff.operations | before | – → 200 StaffPage |
| 171 | `POST /v1/staff/operations/alerts/{id}/review` | Operations | reviewStaffAlert | A+S | staff.access + staff.operations | Mutation, StaffReason | – → 204 |
| 172 | `POST /v1/staff/operations/mail/{id}/retry` | Operations | retryStaffMail | A+S | staff.access + staff.operations | Mutation, StaffReason | object → 202 StaffResult |
| 173 | `GET /v1/staff/ranking-decisions` | Ranking | rankingDecisionHistory | A+S | ranking.preview | kind, subject | – → 200 DecisionHistory |
| 174 | `POST /v1/staff/ranking-decisions` | Ranking | classifyRankingInput | A+S | ranking.compute + ranking.preview | Mutation, StaffReason | RankingDecision → 201 DecisionReceipt |
| 175 | `POST /v1/staff/ranking-runs` | Ranking | queueRankingRun | A+S | ranking.compute + ranking.preview | Mutation, StaffReason | RankingRequest → 200 RankingReceipt, 202 RankingReceipt |
| 176 | `GET /v1/staff/ranking-runs/{id}` | Ranking | readRankingRun | A+S | ranking.preview | kind, institution, offset, excluded | – → 200 RankingRun |
| 177 | `GET /v1/staff/roles` | Admin | listStaffRoles | A+S | staff.access + staff.roles | – | – → 200 StaffRoles |
| 178 | `DELETE /v1/staff/session` | Admin | deleteStaffSession | A+S | staff.access | Mutation | – → 204 |
| 179 | `POST /v1/staff/session` | Admin | createStaffSession | A | staff.access | Mutation | – → 204 |
| 180 | `GET /v1/staff/submissions` | Music | musicQueue | A+S | music.review | offset | – → 200 array |
| 181 | `GET /v1/staff/submissions/{id}` | Music | musicReview | A+S | music.review | – | – → 200 ReviewDetail |
| 182 | `GET /v1/staff/submissions/{id}/artwork` | Music | previewSongArt | A+S | music.review + music.artwork | size | – → 200 image/jpeg |
| 183 | `POST /v1/staff/submissions/{id}/decisions` | Music | decideRelease | A+S | music.review | Mutation, StaffReason | ReleaseDecision → 200 SongChange |
| 184 | `POST /v1/staff/submissions/{id}/start` | Music | beginReview | A+S | music.review | Mutation, StaffReason | ExpectedVersion → 200 SongChange |
| 185 | `GET /v1/staff/support/{id}` | Support | readStaffSupport | A+S | staff.access | StaffReason | – → 200 MaskedAccount |
| 186 | `GET /v1/admin/institutions` | Institutions | listInstitutionRequests | A+S | institutions.membership | cursor | – → 200 object |
| 187 | `GET /v1/admin/media` | Media | listMediaReviews | A+S | profiles.media | cursor | – → 200 MediaDraftPage |
| 188 | `GET /v1/me/media` | Media | listMediaDrafts | A | profiles.media | cursor | – → 200 MediaDraftPage |

## Deployment switches

The [module registry](../../apps/api/internal/modules/modules.go) owns these
values. Public means listed by Set.Public with all switches on. Identity
means that switch alone brings up the identity routes. Worker indicates
that the switch alone makes WorkerDatabase true, not that a complete job
can run. A dash means false in that test. Some switches only change
handler behaviour, aggregation, job selection or response fields.

| CC_MODULES | Public | Identity | Worker |
|---|---|---|---|
| `analytics.audience` | yes | yes | – |
| `analytics.cleanup` | – | – | yes |
| `analytics.collect` | – | yes | – |
| `analytics.export` | yes | yes | – |
| `analytics.providers` | yes | yes | – |
| `analytics.referrals` | yes | yes | – |
| `analytics.releases` | yes | yes | – |
| `analytics.reports` | yes | yes | – |
| `analytics.songs` | yes | yes | – |
| `analytics.summaries` | – | – | – |
| `badges.awards` | – | – | yes |
| `badges.catalogue` | yes | – | – |
| `badges.collections` | yes | yes | – |
| `badges.fan` | – | – | yes |
| `badges.milestones` | – | – | – |
| `badges.releases` | – | – | yes |
| `badges.review` | – | yes | – |
| `charts.current` | yes | – | – |
| `charts.history` | yes | – | – |
| `charts.publish` | – | yes | – |
| `discovery.cleanup` | – | – | yes |
| `discovery.editorial` | yes | yes | – |
| `discovery.emerging` | yes | – | – |
| `discovery.filters` | yes | – | – |
| `discovery.following` | yes | yes | – |
| `discovery.genres` | yes | – | – |
| `discovery.history` | yes | yes | – |
| `discovery.institutions` | yes | – | – |
| `discovery.recommendations` | yes | yes | – |
| `discovery.releases` | yes | – | – |
| `discovery.rising` | yes | – | – |
| `discovery.search` | yes | – | – |
| `discovery.suggestions` | yes | – | – |
| `discovery.trends` | yes | yes | – |
| `engagement.artist_follows` | yes | yes | – |
| `engagement.artist_likes` | yes | yes | – |
| `engagement.blocks` | yes | yes | – |
| `engagement.cleanup` | – | – | yes |
| `engagement.favourites` | yes | yes | – |
| `engagement.genre_follows` | yes | yes | – |
| `engagement.history` | yes | yes | – |
| `engagement.institution_follows` | yes | yes | – |
| `engagement.mutes` | yes | yes | – |
| `engagement.outbound_clicks` | yes | yes | – |
| `engagement.recap` | yes | yes | – |
| `engagement.recommendations` | yes | yes | – |
| `engagement.saves` | yes | yes | – |
| `engagement.shares` | yes | yes | – |
| `engagement.song_likes` | yes | yes | – |
| `engagement.views` | yes | yes | – |
| `identity.delivery` | – | – | yes |
| `identity.email` | yes | yes | – |
| `identity.google` | yes | yes | – |
| `identity.phone` | yes | yes | – |
| `identity.recovery` | yes | yes | – |
| `identity.sessions` | – | yes | – |
| `identity.signup` | yes | – | – |
| `institutions.directory` | yes | – | – |
| `institutions.membership` | yes | yes | – |
| `integrations.account_connections` | yes | yes | yes |
| `integrations.analytics` | yes | – | – |
| `integrations.apple` | yes | – | – |
| `integrations.audiomack` | yes | – | – |
| `integrations.cleanup` | – | – | yes |
| `integrations.imports` | yes | – | – |
| `integrations.manual_refresh` | yes | – | – |
| `integrations.ownership_review` | – | yes | – |
| `integrations.profile_links` | yes | – | – |
| `integrations.song_links` | yes | yes | – |
| `integrations.soundcloud` | yes | – | – |
| `integrations.spotify` | yes | – | – |
| `integrations.sync` | – | – | yes |
| `integrations.youtube` | yes | – | – |
| `moderation.appeals` | yes | yes | – |
| `moderation.cleanup` | – | – | yes |
| `moderation.escalation` | – | yes | yes |
| `moderation.evidence` | yes | – | – |
| `moderation.integrity` | – | – | – |
| `moderation.reports` | yes | yes | – |
| `moderation.review` | – | yes | – |
| `moderation.rights` | yes | – | – |
| `music.artwork` | yes | – | yes |
| `music.cleanup` | – | – | yes |
| `music.drafts` | yes | yes | – |
| `music.public` | yes | – | – |
| `music.review` | – | yes | – |
| `music.scheduling` | yes | yes | yes |
| `music.submissions` | yes | yes | – |
| `notifications.awards` | – | – | – |
| `notifications.charts` | – | – | – |
| `notifications.cleanup` | – | – | yes |
| `notifications.collaborations` | – | – | – |
| `notifications.delivery` | – | – | yes |
| `notifications.digests` | – | – | – |
| `notifications.email` | – | – | yes |
| `notifications.grouping` | – | – | – |
| `notifications.inbox` | yes | yes | – |
| `notifications.integrations` | – | – | – |
| `notifications.preferences` | yes | yes | – |
| `notifications.releases` | – | – | – |
| `notifications.reminders` | – | – | – |
| `profiles.artist` | yes | yes | – |
| `profiles.cleanup` | – | – | yes |
| `profiles.fan` | yes | yes | – |
| `profiles.media` | yes | yes | – |
| `ranking.cleanup` | – | – | yes |
| `ranking.compute` | – | – | yes |
| `ranking.preview` | – | yes | – |
| `staff.access` | – | yes | – |
| `staff.announcements` | – | – | – |
| `staff.approvals` | – | – | – |
| `staff.audit.read` | – | – | – |
| `staff.dashboards` | – | – | – |
| `staff.exports` | – | – | – |
| `staff.operations` | – | – | yes |
| `staff.roles` | – | – | – |

Public discovery suppresses identity.signup without identity.email or
identity.google, analytics.providers without integrations.analytics and
integrations.youtube, and analytics.releases without analytics.reports and
analytics.songs. Internal controls and worker flags cannot be inferred
from the public response. staff.exports and staff.announcements are reserved.
See [staff governance](../modules/staff.md) and the [worker wiring](../../apps/api/internal/app/worker.go).
