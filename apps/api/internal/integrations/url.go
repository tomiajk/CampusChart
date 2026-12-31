// Package integrations separates listening destinations from private grants.
// It has no ranking dependency and never follows user-submitted URLs.
package integrations

import (
	"net/url"
	"regexp"
	"strings"
)

// Destination is safe to display after review. YouTube Music and YouTube
// share a video identity even when listeners use different players.
type Destination struct {
	Provider  string `json:"provider"`
	Recording string `json:"recording_id"`
	URL       string `json:"url"`
}

var (
	video     = regexp.MustCompile("^[A-Za-z0-9_-]{11}$")
	channel   = regexp.MustCompile("^UC[A-Za-z0-9_-]{22}$")
	spotifyID = regexp.MustCompile("^[A-Za-z0-9]{22}$")
	decimal   = regexp.MustCompile("^[1-9][0-9]{0,18}$")
	region    = regexp.MustCompile("^[a-z]{2}$")
	slug      = regexp.MustCompile("^[A-Za-z0-9][A-Za-z0-9._-]{0,149}$")
)

// Parse the authority exactly. Rebuild URLs from accepted resource IDs so
// tracking, redirect parameters, credentials and secret sharing keys cannot
// be persisted. No DNS resolution or redirect probing is necessary.
func parse(raw string, profile bool) (Destination, bool) {
	var d Destination
	if strings.ContainsAny(raw, " \t\r\n") || len(raw) > 2048 || strings.ContainsAny(raw, "\\#") {
		return d, false
	}
	u, err := url.Parse(raw)
	if err != nil || u.Scheme != "https" || u.User != nil || u.RawPath != "" || u.Opaque != "" {
		return d, false
	}
	q, err := url.ParseQuery(u.RawQuery)
	if err != nil || q.Has("secret_token") || q.Has("list") || len(q["v"]) > 1 || len(q["i"]) > 1 {
		return d, false
	}
	host := strings.ToLower(u.Host)
	path := strings.TrimSuffix(u.Path, "/")
	parts := strings.Split(strings.TrimPrefix(path, "/"), "/")
	n := len(parts)
	last := parts[n-1]
	switch host {
	case "www.youtube.com", "youtube.com", "music.youtube.com", "youtu.be":
		d.Provider = "youtube"
		if profile {
			if host == "youtu.be" || !(n == 1 && strings.HasPrefix(last, "@") && slug.MatchString(last[1:]) || n == 2 && parts[0] == "channel" && channel.MatchString(last)) {
				return d, false
			}
			d.URL = "https://www.youtube.com" + path
		} else {
			switch {
			case host == "youtu.be" && n == 1 && !q.Has("v"):
				d.Recording = last
			case host != "youtu.be" && path == "/watch":
				d.Recording = q.Get("v")
			default:
				return d, false
			}
			if !video.MatchString(d.Recording) {
				return d, false
			}
			if host != "music.youtube.com" {
				host = "www.youtube.com"
			}
			d.URL = "https://" + host + "/watch?v=" + d.Recording
		}
	case "open.spotify.com":
		d.Provider = "spotify"
		if n != 2 || !spotifyID.MatchString(last) || profile && parts[0] != "artist" || !profile && parts[0] != "track" {
			return d, false
		}
		d.Recording = last
		d.URL = "https://open.spotify.com" + path
	case "music.apple.com":
		d.Provider = "apple"
		if n < 3 || n > 4 || !region.MatchString(parts[0]) || !decimal.MatchString(last) || n == 4 && !slug.MatchString(parts[2]) {
			return d, false
		}
		kind := parts[1]
		switch {
		case profile && kind == "artist" && !q.Has("i"):
			d.URL = "https://music.apple.com/" + parts[0] + "/artist/" + last
		case !profile && kind == "song" && !q.Has("i"):
			d.Recording = last
		case !profile && kind == "album" && decimal.MatchString(q.Get("i")):
			d.Recording = q.Get("i")
		default:
			return d, false
		}
		if !profile {
			d.URL = "https://music.apple.com/" + parts[0] + "/song/" + d.Recording
		}
	case "soundcloud.com", "www.soundcloud.com", "audiomack.com", "www.audiomack.com":
		d.Provider = strings.TrimSuffix(strings.TrimPrefix(host, "www."), ".com")
		if !slug.MatchString(parts[0]) || !slug.MatchString(last) {
			return d, false
		}
		switch strings.ToLower(parts[0]) {
		case "discover", "search", "sets", "you", "stream", "upload", "charts", "stations", "playlists", "tracks", "pages", "settings", "login", "redirect", "users", "albums", "genres", "tags", "feed", "trending", "songs":
			return d, false
		}
		if profile {
			if n != 1 {
				return d, false
			}
		} else {
			if d.Provider == "soundcloud" {
				if n != 2 {
					return d, false
				}
				switch strings.ToLower(last) {
				case "sets", "reposts", "likes", "tracks", "albums", "popular-tracks", "followers", "following", "comments":
					return d, false
				}
			} else if n != 3 || parts[1] != "song" {
				return d, false
			}
			// Permalinks are provisional identifiers until a licensed adapter can
			// resolve service-native IDs. Include the artist to avoid slug collisions.
			d.Recording = strings.ToLower(parts[0] + "/" + last)
		}
		d.URL = "https://" + d.Provider + ".com" + strings.ToLower(path)
	default:
		return d, false
	}
	return d, true
}

// Profile accepts artist resources only, never recording or playlist URLs.
func Profile(provider, raw string) (string, bool) {
	d, ok := parse(raw, true)
	return d.URL, ok && provider == d.Provider
}
