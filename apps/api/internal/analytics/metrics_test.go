package analytics

import (
	"campuscharts/api/internal/modules"
	"strconv"
	"testing"
	"time"
)

func TestAnalyticsBoundaries(t *testing.T) {
	if cell(" =2+2") != "' =2+2" {
		t.Fatal("spreadsheet formula")
	}
	w := window(time.Date(2026, 1, 4, 23, 1, 0, 0, time.UTC), "12w")
	if date(w.end) != "2026-01-05" || date(w.previous().start) != "2025-07-21" {
		t.Fatal(w)
	}
	g := groups{}
	for i := 0; i < 10; i++ {
		g.add("a", strconv.Itoa(i))
	}
	if g.safe() == nil {
		t.Fatal("ten suppressed")
	}
	for i := 0; i < 9; i++ {
		g.add("b", strconv.Itoa(i))
	}
	if g.safe() != nil {
		t.Fatal("complement leak")
	}
	r := report{coverage: map[string]set{}}
	for d := w.start; d.Before(w.end); d = d.AddDate(0, 0, 1) {
		r.coverage[date(d)] = set{modules.Artist: true, modules.Music: true, modules.ArtistFollows: true, modules.ArtistLikes: true, modules.SongLikes: true, modules.Saves: true}
	}
	r.facts = []fact{{day: "2024-01-01", actor: "1", action: "follow", active: true, eligible: true}, {day: date(w.start), actor: "1", action: "follow"}, {day: date(w.start), actor: "2", action: "like", active: true, eligible: true}}
	v, _ := r.measure(w)
	m := v["metrics"].(object)
	if m["opening_followers"] != 1 || m["net_followers"] != -1 || m["supporters"] != 1 {
		t.Fatal(m)
	}
	delete(r.coverage, date(w.start.AddDate(0, 0, 4)))
	if v, _ := r.measure(w); v["metrics"] != nil {
		t.Fatal(v)
	}
	if compare(object{"metrics": object{"views": 2}}, object{"metrics": object{"views": 0}})["views"].(object)["percent"] != nil {
		t.Fatal("zero baseline")
	}
}
