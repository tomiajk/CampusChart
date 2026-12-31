package analytics

import (
	"campuscharts/api/internal/modules"
	"time"
)

type object map[string]any
type set map[string]bool
type groups map[string]set

func (g groups) add(key, person string) {
	if g[key] == nil {
		g[key] = set{}
	}
	g[key][person] = true
}

// Suppress the entire partition. Publishing a total and all large cells
// would let a reader recover a small remainder by subtraction.
func (g groups) safe() any {
	out := map[string]int{}
	for key, people := range g {
		if len(people) < 10 {
			return nil
		}
		out[key] = len(people)
	}
	return out
}

type fact struct {
	day, actor, target, action, provider, surface, campus string
	active, eligible                                      bool
}
type interval struct{ start, end time.Time }

func window(now time.Time, p string) interval {
	t := now.In(time.FixedZone("Africa/Lagos", 3600))
	end := time.Date(t.Year(), t.Month(), t.Day(), 0, 0, 0, 0, t.Location())
	days := 28
	if p == "7d" {
		days = 7
	}
	if p == "12w" {
		days = 84
		end = end.AddDate(0, 0, -(int(end.Weekday())+6)%7)
	}
	return interval{end.AddDate(0, 0, -days), end}
}
func (w interval) previous() interval { return interval{w.start.Add(w.start.Sub(w.end)), w.start} }
func date(t time.Time) string         { return t.Format(time.DateOnly) }

type report struct {
	artist, song, first string
	flags               modules.Set
	facts               []fact
	coverage            map[string]set
}

// Fold in event order. State at each boundary includes all earlier changes,
// whereas acquisitions and reversals use distinct actor/item pairs. Adding
// daily unique counts would double-count a fan returning on another day.
func (r report) measure(w interval) (object, set) {
	start, end := date(w.start), date(w.end)
	out := object{"start": start, "end_exclusive": end, "status": "complete", "metrics": nil}
	if start < r.first {
		out["status"] = "pre_release"
		return out, nil
	}
	ok := set{}
	for key := range r.coverage[start] {
		ok[key] = true
	}
	for d := w.start; d.Before(w.end); d = d.AddDate(0, 0, 1) {
		c := r.coverage[date(d)]
		if c == nil {
			out["status"] = "missing_coverage"
			return out, nil
		}
		for k := range ok {
			if !c[k] {
				delete(ok, k)
			}
		}
	}
	counts := groups{}
	support, viewers, reacted, openers := set{}, set{}, set{}, set{}
	institutions, surfaces := groups{}, groups{}
	destinations := map[string]int{}
	songs := map[string]int{}
	views, profiles, opens, shares := 0, 0, 0, 0
	for _, e := range r.facts {
		if e.day >= end {
			break
		}
		pair := e.actor + e.target
		switch e.action {
		case "view", "share", "outbound":
			if e.day < start {
				continue
			}
			switch e.action {
			case "view":
				views++
				viewers[e.actor] = true
				surfaces.add(e.surface, e.actor)
				if e.target == r.artist {
					profiles++
				} else {
					songs[e.target]++
				}
			case "share":
				shares++
			case "outbound":
				opens++
				openers[e.actor] = true
				destinations[e.provider]++
			}
		default:
			active := "active_" + e.action
			if e.day < start {
				if e.active && e.eligible {
					counts.add(active, pair)
				} else {
					delete(counts[active], pair)
				}
				continue
			}
			if e.active && e.eligible {
				counts.add(active, pair)
				counts.add(e.action, pair)
				support[e.actor] = true
				institutions.add(e.campus, e.actor)
				if e.action != "follow" {
					reacted[e.actor] = true
				}
			} else {
				if counts[active][pair] {
					counts.add("removed_"+e.action, pair)
				}
				delete(counts[active], pair)
			}
		}
	}
	m := object{}
	reasons := object{}
	put := func(key string, v any, enabled bool) {
		if !enabled {
			m[key] = nil
			reasons[key] = "disabled"
			return
		}
		m[key] = v
		if v == nil {
			reasons[key] = "restricted"
		}
	}
	song := r.song != ""
	music := ok[modules.Music]
	artist := ok[modules.Artist]
	likes := music && ok[modules.SongLikes] && (song || artist && ok[modules.ArtistLikes])
	saves := music && ok[modules.Saves]
	follows := artist && ok[modules.ArtistFollows]
	visits := music && (song || artist) && ok[modules.Views]
	for action, enabled := range map[string]bool{"like": likes, "save": saves, "follow": follows} {
		if action == "follow" && song {
			continue
		}
		for _, prefix := range []string{"", "active_", "removed_"} {
			key := prefix + action
			put(key, len(counts[key]), enabled)
		}
	}
	if !song {
		opening := set{}
		for _, e := range r.facts {
			if e.day >= start {
				break
			}
			if e.action == "follow" {
				if e.active && e.eligible {
					opening[e.actor] = true
				} else {
					delete(opening, e.actor)
				}
			}
		}
		net := len(counts["active_follow"]) - len(opening)
		put("opening_followers", len(opening), follows)
		put("net_followers", net, follows)
		if follows {
			if len(opening) > 0 {
				m["growth_pct"] = 100 * float64(net) / float64(len(opening))
			} else {
				m["growth_pct"] = nil
				reasons["growth_pct"] = "zero_denominator"
			}
		}
		put("adjustments", net-len(counts["follow"])+len(counts["removed_follow"]), follows)
		put("profile_views", profiles, artist && ok[modules.Views])
		put("song_views", songs, music && ok[modules.Views])
	}
	put("views", views, visits)
	put("viewers", len(viewers), visits)
	put("share_intents", shares, music && (song || artist) && ok[modules.Shares])
	outbound := music && ok[modules.Outbound] && ok[modules.SongLinks]
	put("opens", opens, outbound)
	put("openers", len(openers), outbound)
	put("destinations", destinations, outbound)
	valid := likes && saves && (song || follows)
	put("supporters", len(support), valid)
	if r.flags[modules.Audience] {
		put("institutions", institutions.safe(), valid && ok[modules.Audience])
		if institutions["missing"] != nil {
			m["institutions"] = nil
			reasons["institutions"] = "missing_snapshot"
		}
	}
	if r.flags[modules.Referrals] {
		put("referrals", surfaces.safe(), visits && ok[modules.Referrals])
		if w.start.Before(time.Now().AddDate(0, 0, -90)) {
			m["referrals"] = nil
			reasons["referrals"] = "expired"
		}
	}
	if song {
		engaged := 0
		for id := range viewers {
			if reacted[id] {
				engaged++
			}
		}
		put("engagement_pct", 100*float64(engaged)/float64(max(1, len(viewers))), likes && saves && visits)
		if len(viewers) == 0 && likes && saves && visits {
			m["engagement_pct"] = nil
			reasons["engagement_pct"] = "zero_denominator"
		}
	}
	if !valid {
		support = nil
	}
	out["metrics"] = m
	out["unavailable"] = reasons
	return out, support
}
