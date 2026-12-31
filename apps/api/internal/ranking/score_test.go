package ranking

import (
	"fmt"
	"slices"
	"testing"
	"time"
)

func fixture() input {
	p, _ := window("monthly", "2026-12-01", time.Time{})
	return input{Version: version, Period: p, Model: baseline(), Data: snapshot{Artists: map[string]artist{}, Songs: map[string]song{}, Support: []support{}}}
}
func (in *input) addArtist(id, campus string) {
	yes := true
	in.Data.Artists[id] = artist{Owner: "owner-" + id, Account: &yes, Active: true, Recognized: true, Campus: campus}
}
func (in *input) addSong(id string, artists ...string) {
	s := song{Owner: artists[0], Revision: 1, Approved: true, Active: true, Decision: "eligible"}
	for _, a := range artists {
		s.Credits = append(s.Credits, credit{a, "primary", true})
	}
	in.Data.Songs[id] = s
}
func (in *input) add(actor, kind, target, action string) {
	yes := true
	in.Watermark++
	in.Data.Support = append(in.Data.Support, support{ID: in.Watermark, Actor: actor, Kind: kind, Target: target, Action: action, Account: &yes, Retained: true, Decision: "eligible", Occurred: in.Period.Start})
}

// Counts are disjoint in each column. Disjoint supporters across songs keep
// this fixture independent of the per-artist music cap tested separately.
func TestRevision28(t *testing.T) {
	in := fixture()
	for _, a := range []string{"tobsg", "Amara V", "Kayo"} {
		in.addArtist(a, "FUTA")
	}
	in.addSong("Midnight", "tobsg")
	in.addSong("No Pressure", "Kayo")
	in.addSong("City Lights", "Amara V")
	in.addSong("Outside", "tobsg", "Amara V")
	for _, tc := range []struct {
		kind, name          string
		first, second, both int
	}{
		{"song", "Midnight", 40, 30, 20}, {"song", "No Pressure", 50, 22, 30}, {"song", "City Lights", 32, 32, 28}, {"song", "Outside", 20, 15, 10},
		{"artist", "tobsg", 20, 15, 10}, {"artist", "Amara V", 16, 14, 8}, {"artist", "Kayo", 24, 18, 8},
	} {
		x, y := "like", "save"
		if tc.kind == "artist" {
			x, y = "follow", "like"
		}
		for i := range tc.first + tc.second + tc.both {
			actor := fmt.Sprintf("%s-%d", tc.name, i)
			if i < tc.first || i >= tc.first+tc.second {
				in.add(actor, tc.kind, tc.name, x)
			}
			if i >= tc.first {
				in.add(actor, tc.kind, tc.name, y)
			}
		}
	}
	out, err := compute(in)
	if err != nil {
		t.Fatal(err)
	}
	for i, want := range []int64{615, 605, 592} {
		if out.Artists[i].Units != want*scale {
			t.Fatal(out.Artists)
		}
	}
	for i, want := range []int64{388, 364, 340, 170} {
		if out.Songs[i].Units != want*scale {
			t.Fatal(out.Songs)
		}
	}
	if len(out.Songs[3].Campuses) != 1 {
		t.Fatal("duplicate institution")
	}
	before := digest(out)
	slices.Reverse(in.Data.Support)
	again, err := compute(in)
	if err != nil || digest(again) != before {
		t.Fatal("non-deterministic result")
	}
	in.Data.Songs["Outside"].Credits[1].Role = "featured"
	changed, err := compute(in)
	if err != nil {
		t.Fatal(err)
	}
	if changed.Artists[0].Units != 700*scale || changed.Artists[2].Units != 520*scale {
		t.Fatal(changed.Artists)
	}
}

func TestCapsAndExclusions(t *testing.T) {
	in := fixture()
	in.addArtist("a", "one")
	for _, id := range []string{"x", "y", "z"} {
		in.addSong(id, "a")
		for i := range 5 {
			fan := fmt.Sprint(i)
			in.add(fan, "song", id, "like")
			in.add(fan, "song", id, "save")
		}
	}
	for i := range 5 {
		fan := fmt.Sprint(i)
		in.add(fan, "artist", "a", "like")
		in.add(fan, "artist", "a", "follow")
	}
	in.add("owner-a", "song", "x", "like")
	in.add("fraud", "song", "x", "save")
	in.Data.Support[len(in.Data.Support)-1].Decision = "confirmed_fraud"
	in.add("undo", "song", "x", "save")
	in.Data.Support[len(in.Data.Support)-1].Retained = false
	out, e := compute(in)
	if e != nil {
		t.Fatal(e)
	}
	a := out.Artists[0]
	if a.Direct != 30*scale || a.Music != 50*scale || a.Supporters != 5 || a.SongSupporters != 5 || a.Saves != 15 {
		t.Fatal(a)
	}
	for _, s := range out.Songs {
		if s.Units != 25*scale {
			t.Fatal(s)
		}
	}
	if len(out.Exclusions) != 3 {
		t.Fatal(out.Exclusions)
	}
	if _, _, info := selectPage(out.Artists, "", 0, false); !info {
		t.Fatal("small list")
	}
	in.Data.Support[0].Occurred = in.Period.Cutoff
	if _, err := compute(in); err == nil {
		t.Fatal("accepted exact cutoff")
	}
}

func TestPrimarySplit(t *testing.T) {
	in := fixture()
	for _, id := range []string{"a", "b", "c", "d", "e", "f"} {
		in.addArtist(id, id)
	}
	in.addSong("song", "a", "b", "c", "d", "e")
	s := in.Data.Songs["song"]
	s.Credits = append(s.Credits, credit{"f", "featured", true})
	in.Data.Songs["song"] = s
	a := in.Data.Artists["e"]
	a.Active = false
	in.Data.Artists["e"] = a
	in.add("owner-f", "song", "song", "like")
	for i := range 6 {
		in.add(fmt.Sprint(i), "song", "song", "save")
	}
	out, e := compute(in)
	if e != nil {
		t.Fatal(e)
	}
	if len(out.Songs[0].Campuses) != 4 || out.Artists[0].Units != 288 || out.Artists[4].Units != 0 || len(out.Shares) != 5 {
		t.Fatal(out)
	}
	delete(in.Data.Artists, "b")
	if _, e = compute(in); e == nil {
		t.Fatal("missing credit accepted")
	}
}

func TestOrderAndScopes(t *testing.T) {
	rows := []entry{}
	for i := range 105 {
		campus := "a"
		if i >= 101 {
			campus = "b"
		}
		rows = append(rows, entry{ID: fmt.Sprint(i), Campuses: []string{campus}, Units: int64(200 - i)})
	}
	local, n, info := selectPage(rows, "b", 0, false)
	if n != 4 || info || local[0].ID != "101" || *local[0].Position != 1 {
		t.Fatal(local)
	}
	national, _, _ := selectPage(rows, "", 100, false)
	if national[0].Position != nil {
		t.Fatal("beyond top 100")
	}
	a, b := entry{Tie: "a"}, entry{Tie: "b"}
	if order(a, b, true) >= 0 {
		t.Fatal("digest tie")
	}
	b.Saves = 1
	if order(a, b, false) <= 0 {
		t.Fatal("song saves")
	}
	a.Follows = 1
	if order(a, b, true) >= 0 {
		t.Fatal("direct follows")
	}
	b.SongSupporters = 1
	if order(a, b, true) <= 0 {
		t.Fatal("music supporters")
	}
	a.Supporters = 2
	if order(a, b, true) >= 0 {
		t.Fatal("supporter priority")
	}
}

func TestPeriods(t *testing.T) {
	for _, tc := range []struct{ cadence, date, end string }{
		{"weekly", "2026-12-28", "2027-01-03T23:00:00Z"},
		{"monthly", "2028-02-01", "2028-02-29T23:00:00Z"},
		{"yearly", "2026-01-01", "2026-12-31T23:00:00Z"},
	} {
		p, e := window(tc.cadence, tc.date, time.Time{})
		if e != nil || p.End.Format(time.RFC3339) != tc.end {
			t.Fatal(p, e)
		}
		if _, e = window(tc.cadence, tc.date, p.Start); e == nil {
			t.Fatal("empty interval")
		}
	}
	if _, e := window("weekly", "2026-12-29", time.Time{}); e == nil {
		t.Fatal("not Monday")
	}
}
