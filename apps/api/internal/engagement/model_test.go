package engagement

import (
	"net/url"
	"testing"
)

func TestLibraryRules(t *testing.T) {
	for _, tc := range []struct {
		action, kind string
		limit        int
	}{
		{"follow", "genre", 30}, {"follow", "artist", 5000}, {"follow", "institution", 50},
		{"save", "song", 10000}, {"favourite", "artist", 1000}, {"like", "artist", 0}, {"like", "song", 0},
	} {
		r := key{Action: tc.action, Kind: tc.kind}.rule()
		if r.flag == "" || r.limit != tc.limit {
			t.Errorf("invalid rule for %+v", tc)
		}
	}
	for _, k := range []key{{"like", "fan", "1"}, {"follow", "song", "1"}, {"save", "artist", "1"}} {
		if k.rule().flag != "" {
			t.Errorf("unexpected rule for %+v", k)
		}
	}
	if (key{Kind: "genre", ID: "01"}).validID() {
		t.Fatal("non-canonical genre")
	}
}

func TestCursor(t *testing.T) {
	c := cursor{Sort: "name", Value: "Afro-fusion", Key: key{"follow", "genre", "1"}}
	q := url.Values{"sort": {"name"}, "cursor": {c.encode()}}
	if got, ok := page(q); !ok || got != c {
		t.Fatal(got)
	}
	q.Set("sort", "artist")
	if _, ok := page(q); ok {
		t.Fatal("mixed sort order")
	}
	q.Set("cursor", "bad!")
	if _, ok := page(q); ok {
		t.Fatal("accepted invalid cursor")
	}
}

func TestRecapExport(t *testing.T) {
	c, err := recapCard([]byte(`{"year":2026,"fan_name":"private","email":"x@example.test","likes":4,"top_genre":"Highlife"}`))
	if err != nil || c.title != "Highlife" || c.detail != "0 saves     4 likes     0 follows" || c.footer != "0 favourite artists" {
		t.Fatal(c, err)
	}
	if !automated("Crawler") || automated("Mozilla/5.0") {
		t.Fatal("agent classification")
	}
}
