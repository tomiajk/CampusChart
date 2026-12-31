package music

import (
	"strings"
	"testing"
)

func TestDraftAndSubmission(t *testing.T) {
	clean := false
	owner := "11111111-1111-1111-1111-111111111111"
	base := metadata{Title: strings.Repeat("é", 150), Genres: []int{1}, Languages: []int{42}, Explicit: &clean, Released: "2024-02-29", Copyright: "Independent", Type: "clean"}
	if !(metadata{}).valid(owner, false) || (metadata{}).valid(owner, true) || !base.valid(owner, true) {
		t.Fatal("draft and submission requirements differ")
	}
	for name, change := range map[string]func(*metadata){
		"unicode bound":     func(m *metadata) { m.Title += "a" },
		"missing explicit":  func(m *metadata) { m.Explicit = nil },
		"bad date":          func(m *metadata) { m.Released = "2023-02-29" },
		"later original":    func(m *metadata) { m.Original = "2025-02-28" },
		"re-release":        func(m *metadata) { m.Type = "re_release" },
		"duplicate term":    func(m *metadata) { m.Genres = []int{1, 1} },
		"unsupported":       func(m *metadata) { m.Type = "podcast" },
		"owner repeated":    func(m *metadata) { m.Credits = []credit{{Role: "primary", Artist: owner}} },
		"unconfirmed alias": func(m *metadata) { m.Credits = []credit{{Role: "featured", Artist: owner, Name: "Alias"}} },
		"ISRC":              func(m *metadata) { m.ISRC = "invalid" },
	} {
		t.Run(name, func(t *testing.T) {
			m := base
			change(&m)
			if m.valid(owner, true) {
				t.Fatal("accepted invalid metadata")
			}
		})
	}
}
func TestRecordingGrouping(t *testing.T) {
	if recording("music_video") != recording("original") || recording("clean") != recording("explicit") || recording("remix") == recording("original") {
		t.Fatal("recording identity changed")
	}
}
