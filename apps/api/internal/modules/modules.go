// Package modules validates the deployment allowlist before any connections open.
package modules

import (
	"fmt"
	"slices"
	"strings"
)

// Capability names are shared across deployment configuration and public discovery.
const (
	StaffAccess          = "staff.access"
	StaffRoles           = "staff.roles"
	StaffAudit           = "staff.audit.read"
	StaffOps             = "staff.operations"
	StaffDashboard       = "staff.dashboards"
	StaffApprovals       = "staff.approvals"
	StaffExports         = "staff.exports"
	StaffAnnouncements   = "staff.announcements"
	CaseReports          = "moderation.reports"
	CaseReview           = "moderation.review"
	Appeals              = "moderation.appeals"
	Evidence             = "moderation.evidence"
	Rights               = "moderation.rights"
	Integrity            = "moderation.integrity"
	Escalation           = "moderation.escalation"
	CaseCleanup          = "moderation.cleanup"
	Collect              = "analytics.collect"
	Reports              = "analytics.reports"
	SongReports          = "analytics.songs"
	Audience             = "analytics.audience"
	Referrals            = "analytics.referrals"
	ReleaseReports       = "analytics.releases"
	ExportReports        = "analytics.export"
	ProviderReports      = "analytics.providers"
	Summaries            = "analytics.summaries"
	AnalyticsCleanup     = "analytics.cleanup"
	Inbox                = "notifications.inbox"
	NoticePrefs          = "notifications.preferences"
	NoticeDelivery       = "notifications.delivery"
	NoticeEmail          = "notifications.email"
	NoticeCleanup        = "notifications.cleanup"
	NoticeCharts         = "notifications.charts"
	NoticeReleases       = "notifications.releases"
	NoticeAwards         = "notifications.awards"
	NoticeCollaborations = "notifications.collaborations"
	NoticeIntegrations   = "notifications.integrations"
	NoticeReminders      = "notifications.reminders"
	NoticeGrouping       = "notifications.grouping"
	NoticeDigests        = "notifications.digests"
	DiscoveryCleanup     = "discovery.cleanup"
	Discover             = "discovery.institutions"
	Search               = "discovery.search"
	Suggest              = "discovery.suggestions"
	Genres               = "discovery.genres"
	Filters              = "discovery.filters"
	NewMusic             = "discovery.releases"
	Rising               = "discovery.rising"
	Emerging             = "discovery.emerging"
	Following            = "discovery.following"
	ForYou               = "discovery.recommendations"
	SearchHistory        = "discovery.history"
	Editorial            = "discovery.editorial"
	Trends               = "discovery.trends"
	Collections          = "badges.collections"
	FanAwards            = "badges.fan"
	Milestones           = "badges.milestones"
	Releases             = "badges.releases"
	AwardReview          = "badges.review"
	ChartPublish         = "charts.publish"
	ChartCurrent         = "charts.current"
	ChartHistory         = "charts.history"
	RankingCleanup       = "ranking.cleanup"
	RankingCompute       = "ranking.compute"
	RankingPreview       = "ranking.preview"
	HistoryCleanup       = "engagement.cleanup"
	ArtistFollows        = "engagement.artist_follows"
	InstitutionFollows   = "engagement.institution_follows"
	GenreFollows         = "engagement.genre_follows"
	ArtistLikes          = "engagement.artist_likes"
	SongLikes            = "engagement.song_likes"
	Saves                = "engagement.saves"
	Favourites           = "engagement.favourites"
	Shares               = "engagement.shares"
	Views                = "engagement.views"
	Outbound             = "engagement.outbound_clicks"
	History              = "engagement.history"
	Recap                = "engagement.recap"
	Blocks               = "engagement.blocks"
	Mutes                = "engagement.mutes"
	Recommendations      = "engagement.recommendations"
	ProviderCleanup      = "integrations.cleanup"
	Sync                 = "integrations.sync"
	Analytics            = "integrations.analytics"
	ManualRefresh        = "integrations.manual_refresh"
	ProfileLinks         = "integrations.profile_links"
	SongLinks            = "integrations.song_links"
	Claims               = "integrations.ownership_review"
	Connections          = "integrations.account_connections"
	Imports              = "integrations.imports"
	YouTube              = "integrations.youtube"
	Apple                = "integrations.apple"
	Spotify              = "integrations.spotify"
	SoundCloud           = "integrations.soundcloud"
	Audiomack            = "integrations.audiomack"
	DraftCleanup         = "music.cleanup"
	Music                = "music.public"
	Drafts               = "music.drafts"
	Review               = "music.review"
	Submissions          = "music.submissions"
	Scheduling           = "music.scheduling"
	Artwork              = "music.artwork"
	Catalogue            = "badges.catalogue"
	Awards               = "badges.awards"
	Sessions             = "identity.sessions"
	Signup               = "identity.signup"
	Email                = "identity.email"
	Phone                = "identity.phone"
	Recovery             = "identity.recovery"
	Google               = "identity.google"
	Delivery             = "identity.delivery"
	Fan                  = "profiles.fan"
	Artist               = "profiles.artist"
	Media                = "profiles.media"
	Cleanup              = "profiles.cleanup"
	Directory            = "institutions.directory"
	Membership           = "institutions.membership"
)

// Set is a startup snapshot. Runtime handlers only read it.
type Set map[string]bool

// Known returns a fresh catalogue for validation and contract checks. A
// capability being recognized does not enable it in any deployment.
func Known() []string {
	return []string{
		StaffAccess, StaffRoles, StaffAudit, StaffOps, StaffDashboard, StaffApprovals,
		StaffExports, StaffAnnouncements, CaseReports, CaseReview, Appeals, Evidence,
		Rights, Integrity, Escalation, CaseCleanup, Collect, Reports,
		SongReports, Audience, Referrals, ReleaseReports, ExportReports, ProviderReports,
		Summaries, AnalyticsCleanup, Inbox, NoticePrefs, NoticeDelivery, NoticeEmail,
		NoticeCleanup, NoticeCharts, NoticeReleases, NoticeAwards, NoticeCollaborations, NoticeIntegrations,
		NoticeReminders, NoticeGrouping, NoticeDigests, DiscoveryCleanup, Discover, Search,
		Suggest, Genres, Filters, NewMusic, Rising, Emerging,
		Following, ForYou, SearchHistory, Editorial, Trends, Collections,
		FanAwards, Milestones, Releases, AwardReview, ChartPublish, ChartCurrent,
		ChartHistory, RankingCleanup, RankingCompute, RankingPreview, HistoryCleanup, ArtistFollows,
		InstitutionFollows, GenreFollows, ArtistLikes, SongLikes, Saves, Favourites,
		Shares, Views, Outbound, History, Recap, Blocks,
		Mutes, Recommendations, ProviderCleanup, Sync, Analytics, ManualRefresh,
		ProfileLinks, SongLinks, Claims, Connections, Imports, YouTube,
		Apple, Spotify, SoundCloud, Audiomack, DraftCleanup, Music,
		Drafts, Review, Submissions, Scheduling, Artwork, Catalogue,
		Awards, Sessions, Signup, Email, Phone, Recovery,
		Google, Delivery, Fan, Artist, Media, Cleanup,
		Directory, Membership,
	}
}

// Parse rejects unknown switches before clients or workers start.
func Parse(raw string) (Set, error) {
	enabled := Set{}
	if strings.TrimSpace(raw) == "" {
		return enabled, nil
	}
	known := Known()
	for _, item := range strings.Split(raw, ",") {
		key := strings.TrimSpace(item)
		if !slices.Contains(known, key) {
			return nil, fmt.Errorf("unknown module %q", key)
		}
		enabled[key] = true
	}
	return enabled, nil
}

func engagementNames() []string {
	return []string{ArtistFollows, InstitutionFollows, GenreFollows, ArtistLikes, SongLikes, Saves, Favourites, Shares, Views, Outbound, History, Recap, Blocks, Mutes, Recommendations}
}

// Engagement detects enabled request paths independently of maintenance.
func (s Set) Engagement() bool {
	for _, name := range engagementNames() {
		if s[name] {
			return true
		}
	}
	return false
}

// Discovery reports whether any public discovery read needs PostgreSQL.
func (s Set) Discovery() bool {
	return s[Search] || s[Suggest] || s[Discover] || s[Genres] || s[NewMusic] || s[Rising] || s[Emerging] || s[Editorial] || s[Trends]
}

// NotificationWorker keeps optional email, retention and fan-out independent.
func (s Set) NotificationWorker() bool {
	return s[NoticeDelivery] || s[NoticeEmail] || s[NoticeCleanup]
}

// Identity keeps session protection available independently of sign-in switches.
func (s Set) Identity() bool {
	return s[StaffAccess] || s[Escalation] || s[CaseReports] || s[CaseReview] || s[Appeals] || s[Collect] || s[Reports] || s[SongReports] || s[Audience] || s[Referrals] || s[ReleaseReports] || s[ExportReports] || s[ProviderReports] || s[Inbox] || s[NoticePrefs] || s[ForYou] || s[Following] || s[SearchHistory] || s[Editorial] || s[Trends] || s[Collections] || s[AwardReview] || s[ChartPublish] || s[RankingPreview] || s.Engagement() || s[SongLinks] || s[Claims] || s[Connections] || s[Drafts] || s[Review] || s[Submissions] || s[Scheduling] || s[Fan] || s[Artist] || s[Media] || s[Membership] || s[Sessions] || s[Email] || s[Phone] || s[Recovery] || s[Google]
}

// Public deliberately excludes both background workers and internal controls.
func (s Set) Public() []string {
	names := []string{}
	for _, name := range []string{CaseReports, Appeals, Evidence, Rights, Reports, SongReports, Audience, Referrals, ReleaseReports, ExportReports, ProviderReports, Inbox, NoticePrefs, Discover, Search, Suggest, Genres, Filters, NewMusic, Rising, Emerging, Following, ForYou, SearchHistory, Editorial, Trends, Collections, ChartCurrent, ChartHistory, Catalogue, Email, Google, Phone, Recovery, Signup, Fan, Artist, Media, Directory, Membership, Music, Drafts, Submissions, Scheduling, Artwork, ProfileLinks, SongLinks, Connections, Imports, Analytics, ManualRefresh, YouTube, Apple, Spotify, SoundCloud, Audiomack} {
		if name == ProviderReports && (!s[Analytics] || !s[YouTube]) {
			continue
		}
		if name == ReleaseReports && (!s[Reports] || !s[SongReports]) {
			continue
		}
		if s[name] && (name != Signup || s[Email] || s[Google]) {
			names = append(names, name)
		}
	}
	for _, name := range engagementNames() {
		if s[name] {
			names = append(names, name)
		}
	}
	return names
}

// ServerDatabase keeps startup validation and connection ownership in sync.
func (s Set) ServerDatabase() bool {
	return s.Discovery() || s[ChartCurrent] || s[ChartHistory] || s[Catalogue] || s[Music] || s[Directory] || s.Identity()
}

// WorkerDatabase keeps startup validation and connection ownership in sync.
func (s Set) WorkerDatabase() bool {
	return s[Sync] || s[StaffOps] || s[CaseCleanup] || s[Escalation] || s[AnalyticsCleanup] || s.NotificationWorker() || s[DiscoveryCleanup] || s[FanAwards] || s[Releases] || s[RankingCleanup] || s[RankingCompute] || s[HistoryCleanup] || s[ProviderCleanup] || s[Connections] || s[DraftCleanup] || s[Scheduling] || s[Artwork] || s[Cleanup] || s[Awards] || s[Delivery]
}
