package ranking

import (
	"cmp"
	"slices"
	"sort"
)

// Fold repeated evidence into one supporter bucket per subject. Direct and
// music points meet only after both per-supporter caps have been applied.
type bucket struct {
	like, follow, save bool
	music              int64
	saves              int
}
type subject struct {
	entry
	fans map[string]*bucket
}

func newSubject(id, tie string) *subject {
	return &subject{entry: entry{ID: id, Tie: tie, Campuses: []string{}}, fans: map[string]*bucket{}}
}
func (s *subject) fan(id string) *bucket {
	if s.fans[id] == nil {
		s.fans[id] = &bucket{}
	}
	return s.fans[id]
}

func verified(state string) bool { return state == "eligible" || state == "restored" }

type calculation struct {
	in             input
	artists, songs map[string]*subject
	primary        map[string][]string
	contributors   map[string]map[string]bool
	out            result
}

// Eligibility for receiving a share precedes the five-supporter ranking
// threshold. Applying the threshold here would make artist scoring circular.
func (c *calculation) prepare() error {
	data := c.in.Data
	published := map[string]bool{}
	for id, a := range data.Artists {
		if id == "" || a.Owner == "" || a.Account == nil {
			return invalid
		}
		s := newSubject(id, c.in.tie("artist", id))
		c.artists[id] = s
		switch {
		case !a.Active:
			s.Exclusion = "inactive_artist"
		case !*a.Account:
			s.Exclusion = "account_ineligible"
		case a.Campus == "":
			return invalid
		case !a.Recognized:
			s.Exclusion = "retired_institution"
		default:
			s.Campuses = []string{a.Campus}
		}
	}
	for id, track := range data.Songs {
		if id == "" || track.Revision < 1 || track.Owner == "" || track.Decision == "" {
			return invalid
		}
		s := newSubject(id, c.in.tie("song", id))
		c.songs[id] = s
		if !track.Active {
			s.Exclusion = "archived"
			continue
		}
		if !track.Approved {
			return invalid
		}
		// A suspended or inactive publishing owner also hides the release
		// in M05, even when a credited collaborator is still active.
		owner := c.artists[track.Owner]
		if owner == nil {
			return invalid
		}
		if owner.Exclusion != "" {
			s.Exclusion = "unavailable_release"
			continue
		}
		if !verified(track.Decision) {
			s.Exclusion = "song_" + track.Decision
			continue
		}
		c.contributors[id] = map[string]bool{}
		hasOwner := false
		seen := map[string]bool{}
		for _, cr := range track.Credits {
			if cr.Role != "primary" && cr.Role != "featured" {
				return invalid
			}
			if !cr.Confirmed {
				continue
			}
			if cr.Artist != "" {
				a, ok := data.Artists[cr.Artist]
				if !ok || seen[cr.Artist] {
					return invalid
				}
				seen[cr.Artist] = true
				c.contributors[id][a.Owner] = true
			}
			if cr.Role != "primary" {
				continue
			}
			// Unregistered text credits and ineligible co-primaries retain a place
			// in the denominator. Their units cannot flow to another performer.
			c.primary[id] = append(c.primary[id], cr.Artist)
			if cr.Artist == track.Owner {
				hasOwner = true
			}
			a := c.artists[cr.Artist]
			if a == nil || a.Exclusion != "" {
				continue
			}
			published[cr.Artist] = true
			campus := a.Campuses[0]
			if !slices.Contains(s.Campuses, campus) {
				s.Campuses = append(s.Campuses, campus)
			}
		}
		if !hasOwner || len(c.primary[id]) > 5 {
			return invalid
		}
		if len(s.Campuses) == 0 {
			s.Exclusion = "no_eligible_primary"
		}
		sort.Strings(s.Campuses)
	}
	for id, a := range c.artists {
		if a.Exclusion == "" && !published[id] {
			a.Exclusion = "no_published_song"
		}
	}
	return nil
}

func (c *calculation) accept(e support) error {
	if e.ID <= 0 || e.Actor == "" || e.Account == nil || e.Target == "" || e.Decision == "" {
		return invalid
	}
	var item *subject
	var own bool
	switch e.Kind {
	case "artist":
		item = c.artists[e.Target]
		own = c.in.Data.Artists[e.Target].Owner == e.Actor
	case "song":
		item = c.songs[e.Target]
		own = c.contributors[e.Target][e.Actor]
	default:
		return invalid
	}
	if item == nil {
		return invalid
	}
	reason := ""
	switch {
	case !*e.Account:
		reason = "supporter_ineligible"
	case !verified(e.Decision):
		reason = "event_" + e.Decision
	case !e.Retained:
		reason = "undone_or_excluded"
	case own:
		reason = "self_or_contributor"
	case item.Exclusion != "":
		reason = "subject_ineligible"
	}
	if reason != "" {
		c.out.Exclusions[reason]++
		return nil
	}
	b := item.fan(e.Actor)
	switch {
	case e.Action == "like":
		b.like = true
	case e.Kind == "artist" && e.Action == "follow":
		b.follow = true
	case e.Kind == "song" && e.Action == "save":
		b.save = true
	default:
		return invalid
	}
	return nil
}

func (c *calculation) scoreSongs() {
	m := c.in.Model
	for id, s := range c.songs {
		if s.Exclusion != "" {
			continue
		}
		primary := c.primary[id]
		for actor, b := range s.fans {
			var points int64
			if b.like {
				points += m.SongLike
				s.Likes++
			}
			if b.save {
				points += m.Save
				s.Saves++
			}
			units := min(points, m.SongCap) * scale
			s.Units += units
			for _, artist := range primary {
				a := c.artists[artist]
				if a == nil || a.Exclusion != "" {
					continue
				}
				fan := a.fan(actor)
				fan.music += units / int64(len(primary))
				if b.save {
					fan.saves++
				}
			}
		}
		// Aggregate attribution before the artist-level music cap. The capped
		// component is stored separately, since a supporter may back many songs.
		for _, artist := range primary {
			a := c.artists[artist]
			c.out.Shares = append(c.out.Shares, allocation{id, artist, s.Units / int64(len(primary)), a != nil && a.Exclusion == ""})
		}
	}
	slices.SortFunc(c.out.Shares, func(a, b allocation) int { return cmp.Or(cmp.Compare(a.Song, b.Song), cmp.Compare(a.Artist, b.Artist)) })
}

func (c *calculation) scoreArtists() {
	m := c.in.Model
	for _, a := range c.artists {
		for _, fan := range a.fans {
			var points int64
			if fan.like {
				points += m.ArtistLike
				a.Likes++
			}
			if fan.follow {
				points += m.Follow
				a.Follows++
			}
			if fan.music > 0 {
				a.SongSupporters++
			}
			a.Saves += fan.saves
			a.Direct += min(points, m.DirectCap) * scale
			a.Music += min(fan.music, m.MusicCap*scale)
		}
		a.Units = a.Direct + a.Music
	}
}

// Compare exact integers and finish with an edition-specific digest. The
// subject ID is a total-order fallback even in a theoretical hash collision.
func order(a, b entry, artist bool) int {
	if d := cmp.Or(cmp.Compare(b.Units, a.Units), cmp.Compare(b.Supporters, a.Supporters)); d != 0 {
		return d
	}
	if artist {
		if d := cmp.Or(cmp.Compare(b.SongSupporters, a.SongSupporters), cmp.Compare(b.Follows, a.Follows), cmp.Compare(b.Saves, a.Saves)); d != 0 {
			return d
		}
	} else if d := cmp.Or(cmp.Compare(b.Saves, a.Saves), cmp.Compare(b.Likes, a.Likes)); d != 0 {
		return d
	}
	return cmp.Or(cmp.Compare(a.Tie, b.Tie), cmp.Compare(a.ID, b.ID))
}

func (c *calculation) finish(items map[string]*subject, artist bool) []entry {
	rows := make([]entry, 0, len(items))
	for _, s := range items {
		s.Supporters = len(s.fans)
		if s.Exclusion == "" && (s.Supporters < c.in.Model.Minimum || s.Units <= 0) {
			s.Exclusion = "insufficient_support"
		}
		if s.Exclusion != "" {
			c.out.Exclusions[s.Exclusion]++
		}
		rows = append(rows, s.entry)
	}
	slices.SortFunc(rows, func(a, b entry) int { return order(a, b, artist) })
	return rows
}

func compute(in input) (result, error) {
	if in.Version != version || in.Model != baseline() || in.Data.Artists == nil || in.Data.Songs == nil || in.Data.Support == nil {
		return result{}, invalid
	}
	c := calculation{in: in, artists: map[string]*subject{}, songs: map[string]*subject{}, primary: map[string][]string{}, contributors: map[string]map[string]bool{}, out: result{Shares: []allocation{}, Exclusions: map[string]int{}}}
	if err := c.prepare(); err != nil {
		return result{}, err
	}
	for _, e := range in.Data.Support {
		if e.Occurred.Before(in.Period.Start) || !e.Occurred.Before(in.Period.Cutoff) || e.ID > in.Watermark {
			return result{}, invalid
		}
		if err := c.accept(e); err != nil {
			return result{}, err
		}
	}
	c.scoreSongs()
	c.scoreArtists()
	c.out.Artists = c.finish(c.artists, true)
	c.out.Songs = c.finish(c.songs, false)
	return c.out, nil
}
