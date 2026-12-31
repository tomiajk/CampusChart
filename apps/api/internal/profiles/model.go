// Package profiles owns fan and artist presentation, identity-independent
// artist IDs, media publication and the account deletion grace period.
package profiles

import (
	"net/url"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"

	"golang.org/x/text/cases"
	"golang.org/x/text/unicode/norm"
)

// Keep the spelling for display and fold a separate lookup key. NFC makes
// precomposed and decomposed accents collide without collapsing punctuation.
func key(name string) string { return cases.Fold().String(norm.NFC.String(name)) }

func validName(name string) bool {
	n := utf8.RuneCountInString(name)
	if n < 2 || n > 40 || strings.TrimSpace(name) != name || strings.Contains(name, "  ") {
		return false
	}
	for _, c := range name {
		if !unicode.IsLetter(c) && !unicode.IsNumber(c) && !strings.ContainsRune("_ .'-’", c) {
			return false
		}
	}
	return true
}

type privacy struct {
	Institution bool `json:"institution"`
	Medals      bool `json:"medals"`
	Followers   bool `json:"follower_count"`
	Streaming   bool `json:"streaming_links"`
	Social      bool `json:"social_links"`
	Biography   bool `json:"biography"`
	Sharing     bool `json:"sharing"`
	Indexing    bool `json:"indexing"`
	FullName    bool `json:"full_name"`
	Department  bool `json:"department"`
	Following   bool `json:"following"`
	Online      bool `json:"online"`
	Recent      bool `json:"recent_activity"`
}

func defaults() privacy {
	return privacy{Institution: true, Medals: true, Followers: true, Streaming: true, Social: true, Biography: true, Sharing: true, Indexing: true}
}

type details struct {
	FullName   string            `json:"full_name,omitempty"`
	Gender     string            `json:"gender,omitempty"`
	Birth      string            `json:"birth_date,omitempty"`
	Bio        string            `json:"biography,omitempty"`
	Favourites []string          `json:"favourite_genres,omitempty"`
	Primary    string            `json:"primary_genre,omitempty"`
	Secondary  []string          `json:"secondary_genres,omitempty"`
	Social     []string          `json:"social_links,omitempty"`
	Streaming  map[string]string `json:"streaming_links,omitempty"`
}

func genres(values []string, max int) bool {
	if len(values) > max {
		return false
	}
	seen := map[string]bool{}
	for _, v := range values {
		k := key(strings.TrimSpace(v))
		if k == "" || seen[k] || len(v) > 80 {
			return false
		}
		seen[k] = true
	}
	return true
}

func hostname(raw string) string {
	u, e := url.Parse(raw)
	if e != nil || u.Scheme != "https" || u.User != nil || u.Port() != "" || len(raw) > 1024 {
		return ""
	}
	return strings.ToLower(u.Hostname())
}

func (d details) valid(artist bool) bool {
	if utf8.RuneCountInString(d.Bio) > 500 || len(d.FullName) > 240 || len(d.Gender) > 80 || !genres(d.Favourites, 5) {
		return false
	}
	if d.Birth != "" {
		date, e := time.Parse(time.DateOnly, d.Birth)
		if e != nil || date.After(time.Now()) || artist {
			return false
		}
	}
	if !artist {
		return d.Primary == "" && len(d.Secondary) == 0 && len(d.Social) == 0 && len(d.Streaming) == 0
	}
	if !genres(append([]string{d.Primary}, d.Secondary...), 4) || len(d.Social) > 5 {
		return false
	}
	for _, v := range d.Social {
		if hostname(v) == "" {
			return false
		}
	}
	supported := map[string]string{"spotify": "open.spotify.com", "apple": "music.apple.com", "youtube": "youtube.com", "audiomack": "audiomack.com", "soundcloud": "soundcloud.com"}
	for provider, v := range d.Streaming {
		host := hostname(v)
		domain := supported[provider]
		if domain == "" || host != domain && !strings.HasSuffix(host, "."+domain) {
			return false
		}
	}
	return true
}

// The deferred student criterion contributes neither points nor a denominator.
// Work in quarter-percent units to preserve 87.5% when both links are absent.
func (d details) completion(picture, cover bool) float64 {
	points := 40 // active artist requires username, institution and primary genre
	if picture {
		points += 15
	}
	if cover {
		points += 5
	}
	if strings.TrimSpace(d.Bio) != "" {
		points += 10
	}
	if len(d.Social) > 0 {
		points += 5
	}
	if len(d.Streaming) > 0 {
		points += 5
	}
	return float64(points) * 100 / 80
}
