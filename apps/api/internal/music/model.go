// Package music owns canonical songs, credit consent and reviewed publication.
// Provider connections and competitive scoring have no part in this workflow.
package music

import (
	"regexp"
	"strings"
	"time"
	"unicode/utf8"
)

var (
	uuid = regexp.MustCompile("^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$")
	isrc = regexp.MustCompile("^[A-Z]{2}[A-Z0-9]{3}[0-9]{7}$")
)

type credit struct {
	Role   string `json:"role"`
	Artist string `json:"artist_id,omitempty"`
	Name   string `json:"name,omitempty"`
}

// The owner is always primary credit zero. Only additional artists come from
// the request. An explicit false must remain distinguishable from an omission.
type metadata struct {
	Title       string   `json:"title,omitempty"`
	Genres      []int    `json:"genres,omitempty"`
	Languages   []int    `json:"languages,omitempty"`
	Released    string   `json:"release_date,omitempty"`
	Original    string   `json:"original_date,omitempty"`
	Explicit    *bool    `json:"explicit,omitempty"`
	Type        string   `json:"version_type,omitempty"`
	Copyright   string   `json:"copyright_owner,omitempty"`
	Art         string   `json:"artwork_id,omitempty"`
	Credits     []credit `json:"credits,omitempty"`
	Description string   `json:"description,omitempty"`
	ISRC        string   `json:"isrc,omitempty"`
	Duration    *int     `json:"duration_seconds,omitempty"`
	Label       string   `json:"label,omitempty"`
	Producers   []string `json:"producers,omitempty"`
	Writers     []string `json:"songwriters,omitempty"`
	Composer    string   `json:"composer,omitempty"`
	Related     string   `json:"related_song_id,omitempty"`
}

func fits(s string, n int) bool {
	return s == strings.TrimSpace(s) && !strings.ContainsRune(s, 0) && utf8.RuneCountInString(s) <= n
}
func validIDs(ids []int, limit int) bool {
	if len(ids) > limit {
		return false
	}
	seen := map[int]bool{}
	for _, i := range ids {
		if i < 1 || i > 2147483647 || seen[i] {
			return false
		}
		seen[i] = true
	}
	return true
}

// Missing fields are legal during autosave. Malformed supplied fields never
// become revisions, so later review can parse dates and IDs without guessing.
func (m metadata) valid(owner string, complete bool) bool {
	if complete && (m.Title == "" || len(m.Genres) == 0 || len(m.Languages) == 0 || m.Released == "" || m.Explicit == nil || m.Type == "" || m.Copyright == "") {
		return false
	}
	if !fits(m.Title, 150) || !fits(m.Label, 150) || !fits(m.Copyright, 200) ||
		!fits(m.Composer, 150) || !fits(m.Description, 2000) ||
		!validIDs(m.Genres, 4) || !validIDs(m.Languages, 5) ||
		m.Duration != nil && *m.Duration <= 0 || m.ISRC != "" && !isrc.MatchString(m.ISRC) ||
		m.Art != "" && !uuid.MatchString(m.Art) || m.Related != "" && !uuid.MatchString(m.Related) {
		return false
	}
	switch m.Type {
	case "", "original", "clean", "explicit", "music_video", "lyric_video", "visualizer", "remaster", "sped_up", "slowed", "instrumental", "acoustic", "live", "remix", "cover", "re_recording", "freestyle", "re_release":
	default:
		return false
	}
	if m.Explicit != nil && (m.Type == "clean" && *m.Explicit || m.Type == "explicit" && !*m.Explicit) {
		return false
	}
	for _, d := range []string{m.Released, m.Original} {
		if d != "" {
			if _, err := time.Parse(time.DateOnly, d); err != nil || strings.HasPrefix(d, "0000") {
				return false
			}
		}
	}
	if complete && m.Type == "re_release" && m.Original == "" || m.Released != "" && m.Original > m.Released {
		return false
	}
	if len(m.Producers) > 10 || len(m.Writers) > 20 {
		return false
	}
	for _, group := range [][]string{m.Producers, m.Writers} {
		for _, s := range group {
			if s == "" || !fits(s, 150) {
				return false
			}
		}
	}
	seen := map[string]bool{owner: true}
	primary, featured := 1, 0
	for _, c := range m.Credits {
		switch c.Role {
		case "primary":
			primary++
		case "featured":
			featured++
		default:
			return false
		}
		if c.Artist != "" {
			if seen[c.Artist] || !uuid.MatchString(c.Artist) || c.Name != "" {
				return false
			}
			seen[c.Artist] = true
		} else if c.Name == "" || !fits(c.Name, 150) {
			return false
		}
	}
	return primary <= 5 && featured <= 10
}

// Different performances need linked song IDs. Presentation variants of the
// same recording share its ID and cannot create a second chart history.
func recording(kind string) string {
	switch kind {
	case "instrumental", "acoustic", "live", "remix", "cover", "re_recording", "freestyle":
		return kind
	}
	return "original"
}
