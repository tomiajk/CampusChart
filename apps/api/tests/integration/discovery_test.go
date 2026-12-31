package integration

import (
	"campuscharts/api/internal/config"
	"campuscharts/api/internal/discovery"
	"campuscharts/api/internal/engagement"
	"campuscharts/api/internal/httpapi"
	"campuscharts/api/internal/identity"
	"campuscharts/api/internal/modules"
	"fmt"
	"log/slog"
	"strings"
	"testing"
	"time"
)

func TestDiscovery(t *testing.T) {
	f := chartFixture(t)
	owner, fan, editor, reviewer := f.user(false), f.user(false), f.user(true), f.user(true)
	school := f.school(editor)
	artist := f.create(owner, "Band Aurora", school)["artist_id"].(string)
	f.musicRoutes(true)
	song := f.call(owner, "POST", "/v1/me/songs", jsonMap{"request_id": fan.account, "metadata": jsonMap{"title": "Écho Beach", "genres": []int{1, 2}, "explicit": false, "release_date": time.Now().UTC().Format(time.DateOnly)}}, 201)["id"].(string)
	f.sql("INSERT INTO music.credit(song,num,position,role,name,accepted) VALUES($1,1,8,'featured','Guest Vocal',true)", song)
	f.sql("INSERT INTO music.submission(song,num,declaration,state,published_at) VALUES($1,1,'v1','published',now())", song)
	f.sql("INSERT INTO music.review(submission,reviewer,decision,reason) SELECT id,$2,'approve','fixture' FROM music.submission WHERE song=$1", song, editor.account)
	f.sql("UPDATE music.song SET published=1 WHERE id=$1", song)
	f.call(member{}, "GET", "/v1/songs/"+song, nil, 200)
	f.call(member{}, "GET", "/v1/songs/"+song+"/artwork", nil, 404)
	flags := modules.Set{modules.Search: true, modules.Suggest: true, modules.Filters: true, modules.SearchHistory: true, modules.Discover: true, modules.ForYou: true, modules.Following: true, modules.Editorial: true, modules.Trends: true, modules.NewMusic: true, modules.Genres: true, modules.Emerging: true, modules.Rising: true}
	r := httpapi.New(slog.New(slog.DiscardHandler), flags.Public())
	guard := identity.Protect(f.p, config.Identity{Key: f.key})
	engagement.Register(r, f.p, guard, flags, f.store)
	discovery.Register(r, f.p, guard, flags)
	// Public search must work without M01 or private discovery switches.
	public := modules.Set{modules.Search: true}
	browse := httpapi.New(slog.New(slog.DiscardHandler), public.Public())
	discovery.Register(browse, f.p, nil, public)
	f.h = browse
	f.call(member{}, "GET", "/v1/search?q=echo", nil, 200)
	f.call(member{}, "GET", "/v1/explore?institution="+school, nil, 404)
	f.call(member{}, "GET", "/v1/me/discovery", nil, 404)
	f.h = r
	get := func(path string) jsonMap { t.Helper(); return f.call(member{}, "GET", "/v1/"+path, nil, 200) }
	for _, q := range []string{"echo", "Guest+Vocal", "band", "afrobeat", "TTI"} {
		page := get("search?type=song&genre=2&institution=" + school + "&q=" + q)
		if len(page["items"].([]any)) != 1 {
			t.Fatal(q, page)
		}
	}
	cursor := get("search?limit=1")["next_cursor"].(string)
	if cursor == "" || len(get("search?limit=1&cursor=" + cursor)["items"].([]any)) != 1 {
		t.Fatal("paging")
	}
	get("search/suggestions?q=ec")
	local := "institutions/" + school + "/highlights"
	if !strings.Contains(stringify(get(local)["sections"]), "new_releases") {
		t.Fatal(get(local))
	}
	get("genres/2")
	for _, q := range []string{"a", "b", "c", "d", "e", "f", "F"} {
		f.call(fan, "POST", "/v1/me/searches", jsonMap{"query": q}, 204)
	}
	f.number(5, "SELECT count(*) FROM engagement.history WHERE actor=$1", fan.account)
	f.call(fan, "PATCH", "/v1/me/preferences", jsonMap{"search_history": false}, 200)
	if w := f.send(fan, "GET", "/v1/me/searches", nil); w.Body.String() != "[]" {
		t.Fatal(w.Body.String())
	}
	f.call(fan, "DELETE", "/v1/me/searches", nil, 204)
	f.number(0, "SELECT count(*) FROM engagement.history WHERE actor=$1", fan.account)
	f.call(fan, "GET", "/v1/me/following", nil, 200)
	feed := func() string {
		w := f.send(fan, "GET", "/v1/me/discovery?institution="+school, nil)
		if w.Code != 200 {
			t.Fatal(w.Body.String())
		}
		return w.Body.String()
	}
	if !strings.Contains(feed(), artist) {
		t.Fatal(feed())
	}
	f.call(fan, "PATCH", "/v1/me/preferences", jsonMap{"recommendations": false}, 200)
	if strings.Contains(feed(), "institution") {
		t.Fatal("personalized reason after opt out")
	}
	f.call(fan, "PATCH", "/v1/me/preferences", jsonMap{"recommendations": true}, 200)
	f.call(fan, "POST", "/v1/me/dismissals", jsonMap{"id": artist}, 204)
	if feed() != "[]" {
		t.Fatal(feed())
	}
	f.call(fan, "DELETE", "/v1/me/dismissals/"+artist, nil, 204)
	pick := "/v1/staff/discovery-picks"
	proposal := f.call(editor, "POST", pick, jsonMap{"id": song, "kind": "song", "reason": "Campus spotlight", "start": time.Now().Add(-time.Minute), "end": time.Now().Add(time.Hour)}, 201)
	path := pick + "/" + proposal["id"].(string)
	f.call(reviewer, "GET", path, nil, 200)
	f.call(editor, "POST", path+"/approve", nil, 409)
	f.call(reviewer, "POST", path+"/approve", nil, 204)
	for i := 1; i <= 20; i++ {
		person := f.user(false)
		f.call(person, "POST", "/v1/me/search-selections", jsonMap{"id": song, "kind": "song"}, 204)
		if i == 9 || i == 10 || i == 19 || i == 20 {
			_, loc := get(local)["sections"].(jsonMap)["trending"]
			_, nat := get("explore")["sections"].(jsonMap)["trending"]
			if loc != (i >= 10) || nat != (i >= 20) {
				t.Fatal(i, loc, nat)
			}
		}
	}
	// Vary original source dates without a wall-clock sleep.
	sections := func() jsonMap { return get(local)["sections"].(jsonMap) }
	if sections()["emerging"] == nil {
		t.Fatal("missing emerging artist")
	}
	f.sql("UPDATE music.revision SET metadata=jsonb_set(metadata,'{release_date}',to_jsonb((now() AT TIME ZONE 'Africa/Lagos')::date-30)) WHERE song=$1", song)
	if s := sections(); s["new_releases"] != nil || s["recently_added"] == nil {
		t.Fatal(s)
	}
	f.sql("UPDATE music.submission SET published_at=now()-interval '91 days' WHERE song=$1", song)
	if s := sections(); s["recently_added"] != nil || s["emerging"] != nil {
		t.Fatal(s)
	}
	f.sql("INSERT INTO charts.activation VALUES('ng-v1',$1,'fixture',$1,now())", editor.account)
	f.sql("INSERT INTO charts.series(id,kind,cadence) VALUES($1,'artist','weekly')", artist)
	// Only adjacent official editions may generate a rise.
	for i, pos := range []int{32, 9, 1} {
		var edition string
		if err := f.p.QueryRow(t.Context(), `INSERT INTO charts.proposal(series,starts_at,ends_at,version,preparer,checksum,candidates)
 SELECT $1,date_trunc('week',now())+$2::int*interval '7 days',date_trunc('week',now())+($2::int+1)*interval '7 days',
 'ng-v1',$3,'test','[]' RETURNING id`, artist, []int{-4, -3, -1}[i], editor.account).Scan(&edition); err != nil {
			t.Fatal(err)
		}
		f.sql("INSERT INTO charts.edition SELECT id,series,starts_at FROM charts.proposal WHERE id=$1", edition)
		f.sql("INSERT INTO charts.revision(id,edition,number,reviewer) VALUES($1,$1,1,$2)", edition, reviewer.account)
		f.sql("INSERT INTO charts.placement VALUES($1,$2,$3,60,ARRAY[$4::uuid])", edition, pos, artist, school)
		rising := sections()["rising"]
		if i == 1 {
			if rising == nil || rising.([]any)[0].(jsonMap)["gain"] != float64(23) {
				t.Fatal(rising)
			}
		} else if rising != nil {
			t.Fatal("false rise", rising)
		}
	}
	f.sql("UPDATE discovery.selection SET selected_at=now()-interval '25 hours'")
	if err := discovery.Cleanup(t.Context(), f.p); err != nil {
		t.Fatal(err)
	}
	f.number(0, "SELECT count(*) FROM discovery.selection")
	f.sql("UPDATE music.song SET archived=true WHERE id=$1", song)
	if len(get("search?type=song&q=echo")["items"].([]any)) != 0 || strings.Contains(stringify(get(local)), song) {
		t.Fatal("archived content escaped")
	}
}
func stringify(v any) string { return fmt.Sprint(v) }
