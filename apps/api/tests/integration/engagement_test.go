package integration

import (
	"encoding/json"
	"image/png"
	"log/slog"
	"strconv"
	"strings"
	"testing"
	"time"

	"campuscharts/api/internal/config"
	"campuscharts/api/internal/engagement"
	"campuscharts/api/internal/httpapi"
	"campuscharts/api/internal/identity"
	"campuscharts/api/internal/modules"
)

func (f *fixture) engage(likes bool) {
	flags := modules.Set{modules.Music: true, modules.Recommendations: true, modules.Artist: true, modules.Directory: true, modules.SongLinks: true, modules.YouTube: true, modules.Spotify: true,
		modules.ArtistFollows: true, modules.ArtistLikes: likes, modules.SongLikes: likes, modules.Saves: true, modules.Favourites: true, modules.GenreFollows: true, modules.InstitutionFollows: true, modules.Recap: true, modules.Views: true, modules.Outbound: true, modules.Shares: true, modules.History: true, modules.Mutes: true, modules.Blocks: true}
	r := httpapi.New(slog.New(slog.DiscardHandler), flags.Public())
	engagement.Register(r, f.p, identity.Protect(f.p, config.Identity{Key: f.key}), flags, f.store)
	f.h = r
}

const library = "/v1/me/library"
const activity = "/v1/me/activity"

func (f *fixture) number(want int, q string, args ...any) {
	f.Helper()
	var n int
	if err := f.p.QueryRow(f.Context(), q, args...).Scan(&n); err != nil || n != want {
		f.Fatalf("got %d want %d for %s: %v", n, want, q, err)
	}
}
func (f *fixture) history(m member, kind string) []jsonMap {
	f.Helper()
	w := f.send(m, "GET", "/v1/me/history/"+kind, nil)
	var items []jsonMap
	if w.Code != 200 || json.Unmarshal(w.Body.Bytes(), &items) != nil {
		f.Fatal(w.Body.String())
	}
	return items
}

func TestEngagementLibrary(t *testing.T) {
	f := install(t)
	a, b := f.user(false), f.user(false)
	second := f.session(a.account)
	campus := f.school(f.user(true))
	me := f.create(a, "Listener "+random()[:8], campus)["artist_id"].(string)
	id := f.create(b, "Example "+random()[:8], campus)["artist_id"].(string)
	f.engage(true)
	follow := library + "/follow/artist/" + id
	like := library + "/like/artist/" + id
	favourite := library + "/favourite/artist/" + id
	f.call(member{}, "GET", library, nil, 401)
	f.call(b, "PUT", follow, nil, 403)
	f.call(b, "PUT", like, nil, 403)
	for _, path := range []string{follow, favourite, like, library + "/follow/genre/1", library + "/follow/institution/" + campus} {
		f.call(a, "PUT", path, nil, 204)
		f.call(second, "PUT", path, nil, 204)
	}
	f.number(5, "SELECT count(*) FROM engagement.event WHERE actor=$1", a.account)
	f.call(second, "DELETE", favourite, nil, 204)
	if got := f.call(second, "GET", library+"?sort=name&q=Example", nil, 200)["items"].([]any); len(got) != 2 {
		t.Fatal(got)
	}
	if got := f.call(b, "GET", library, nil, 200)["items"].([]any); len(got) != 0 {
		t.Fatal("library leaked")
	}
	counts := "/v1/engagement/artist/" + id
	if got := f.call(member{}, "GET", counts, nil, 200); got["followers"] != float64(1) || got["likes"] != float64(1) {
		t.Fatal(got)
	}
	if target := f.call(member{}, "GET", "/v1/share/artist/"+id, nil, 200); target["path"] != "/artists/"+id {
		t.Fatal(target)
	}
	if target := f.call(member{}, "GET", "/v1/share/institution/"+campus, nil, 200); target["path"] != "/campuses/"+campus {
		t.Fatal(target)
	}
	f.card(member{}, "/v1/share/artist/"+id+"/card?format=wide&style=paper", 1200, 630)
	f.sql("UPDATE profiles.privacy SET settings=settings||'{\"follower_count\":false,\"sharing\":false}' WHERE artist_id=$1", id)
	f.call(member{}, "GET", "/v1/share/artist/"+id, nil, 404)
	f.call(member{}, "GET", "/v1/share/artist/"+id+"/card", nil, 404)
	if f.call(member{}, "GET", counts, nil, 200)["followers"] != nil {
		t.Fatal("hidden count visible")
	}
	f.call(a, "DELETE", like, nil, 204)
	f.engage(false)
	f.call(a, "PUT", like, nil, 404)
	f.engage(true)
	f.call(a, "PUT", like, nil, 204)
	f.number(1, "SELECT count(*) FROM engagement.acquisition WHERE actor=$1 AND action='like'", a.account)
	year := time.Now().UTC().Add(time.Hour).Year()
	cardPath := "/v1/me/recaps/" + strconv.Itoa(year) + "/card"
	f.call(member{}, "GET", cardPath, nil, 401)
	f.card(second, cardPath, 1080, 1350)
	recap := f.call(a, "GET", "/v1/me/recaps/"+strconv.Itoa(year), nil, 200)
	if recap["likes"] != float64(1) || recap["follows"] != float64(3) || recap["favourites"] != float64(1) {
		t.Fatal(recap)
	}
	f.call(b, "PUT", library+"/follow/artist/"+me, nil, 204)
	block := library + "/block/artist/" + id
	f.call(a, "PUT", block, nil, 204)
	f.number(0, "SELECT count(*) FROM engagement.relationship WHERE actor IN ($1,$2) AND kind='artist' AND action='follow'", a.account, b.account)
	f.call(b, "PUT", library+"/follow/artist/"+me, nil, 403)
	f.call(a, "DELETE", block, nil, 204)
	f.call(a, "PUT", follow, nil, 204)
	batch := jsonMap{"items": []jsonMap{{"action": "follow", "type": "artist", "id": id}, {"action": "like", "type": "artist", "id": id}}}
	f.call(a, "POST", library+"/remove", batch, 422)
	batch["confirm"] = true
	items := batch["items"].([]jsonMap)
	oversized := make([]jsonMap, 31)
	for i := range oversized {
		oversized[i] = items[0]
	}
	f.call(a, "POST", library+"/remove", jsonMap{"confirm": true, "items": oversized}, 422)
	f.call(a, "POST", library+"/remove", jsonMap{"confirm": true, "items": []jsonMap{items[0], {"action": "like", "type": "artist", "id": "invalid"}}}, 404)
	f.number(1, "SELECT count(*) FROM engagement.relationship WHERE actor=$1 AND action='follow' AND target=$2", a.account, id)
	f.call(a, "POST", library+"/remove", batch, 204)
	f.number(0, "SELECT count(*) FROM engagement.relationship WHERE actor=$1 AND kind='artist'", a.account)
	f.sql("UPDATE profiles.owner SET suspended=true WHERE account_id=$1", a.account)
	f.call(a, "PUT", follow, nil, 403)
}

func TestEngagementActivity(t *testing.T) {
	f := install(t)
	artist, listener := f.user(false), f.user(false)
	collaborator := f.user(false)
	guestID := f.create(collaborator, "Feature "+random()[:8], f.school(f.user(true)))["artist_id"].(string)
	id := f.create(artist, "Band "+random()[:8], f.school(f.user(true)))["artist_id"].(string)
	f.musicRoutes(true)
	song := f.call(artist, "POST", "/v1/me/songs", jsonMap{"request_id": listener.account, "metadata": jsonMap{"title": "Music", "explicit": false, "genres": []int{1}}}, 201)["id"].(string)
	// Seed approved M05/M06 fixtures. Playback APIs are never contacted.
	f.sql("INSERT INTO music.submission(song,num,declaration,state,published_at) VALUES($1,1,'v1','published',now())", song)
	f.sql("INSERT INTO music.review(submission,reviewer,decision,reason) SELECT id,$2,'approve','fixture' FROM music.submission WHERE song=$1", song, f.user(true).account)
	f.sql("UPDATE music.song SET published=1 WHERE id=$1", song)
	f.engage(true)
	f.call(listener, "PUT", library+"/follow/artist/"+id, nil, 204)
	f.sql("INSERT INTO music.credit(song,num,position,role,artist,accepted) VALUES($1,1,1,'featured',$2,true)", song, guestID)
	f.call(collaborator, "PUT", library+"/like/song/"+song, nil, 403)
	f.call(listener, "PUT", library+"/block/artist/"+guestID, nil, 204)
	f.call(listener, "PUT", library+"/like/song/"+song, nil, 403)
	f.call(listener, "DELETE", library+"/block/artist/"+guestID, nil, 204)
	recommended := func(want bool) {
		t.Helper()
		w := f.send(listener, "GET", "/v1/me/recommendations", nil)
		if w.Code != 200 || strings.Contains(w.Body.String(), song) != want {
			t.Fatal(w.Body.String())
		}
	}
	recommended(true)
	f.call(listener, "PUT", library+"/mute/artist/"+id, nil, 204)
	recommended(false)
	f.call(listener, "DELETE", library+"/mute/artist/"+id, nil, 204)
	recommended(true)
	save := library + "/save/song/" + song
	f.call(listener, "PUT", save, nil, 204)
	f.call(artist, "PUT", save, nil, 204)
	f.call(artist, "PUT", library+"/like/song/"+song, nil, 403)
	f.number(0, "SELECT count(*) FROM engagement.acquisition WHERE actor=$1", artist.account)
	for _, provider := range []string{"youtube", "spotify"} {
		rec := random()
		f.sql("INSERT INTO integrations.recording(provider,recording,song) VALUES($1,$2,$3)", provider, rec, song)
		var link string
		if err := f.p.QueryRow(t.Context(), "INSERT INTO integrations.claim(song,provider,recording,url,state) VALUES($1,$2,$3,'https://example.test','confirmed') RETURNING id::text", song, provider, rec).Scan(&link); err != nil {
			t.Fatal(err)
		}
		body := jsonMap{"action": "outbound", "type": "song", "id": song, "link_id": link}
		f.call(listener, "POST", activity, body, 204)
		f.call(artist, "POST", activity, body, 204)
		f.call(member{}, "POST", activity, body, 401)
	}
	f.number(1, "SELECT count(*) FROM engagement.daily WHERE target=$1", song)
	if got := f.history(listener, "outbound"); len(got) != 2 || got[0]["provider"] != "spotify" {
		t.Fatal(got)
	}
	prefs := "/v1/me/preferences"
	p := f.call(listener, "PATCH", prefs, jsonMap{"recent_views": false}, 200)
	if p["recent_opens"] != true || p["recent_views"] != false {
		t.Fatal(p)
	}
	view := jsonMap{"action": "view", "type": "artist", "id": id}
	f.call(listener, "POST", activity, view, 204)
	if len(f.history(listener, "view")) != 0 {
		t.Fatal("paused history")
	}
	f.call(listener, "PATCH", prefs, jsonMap{"recent_views": true}, 200)
	f.call(listener, "POST", activity, view, 204)
	f.call(listener, "POST", activity, view, 204)
	f.number(1, "SELECT count(*) FROM engagement.daily WHERE actor=$1 AND action='view'", listener.account)
	f.call(listener, "POST", activity, jsonMap{"action": "share", "type": "song", "id": song}, 204)
	for i := range 6 {
		f.call(listener, "POST", activity, jsonMap{"action": "search", "query": strconv.Itoa(i)}, 204)
	}
	searches := f.history(listener, "search")
	if len(searches) != 5 {
		t.Fatal(searches)
	}
	entry := searches[0]["id"].(string)
	f.call(f.user(false), "DELETE", "/v1/me/history/search/"+entry, nil, 204)
	f.call(listener, "DELETE", "/v1/me/history/view/"+entry, nil, 204)
	if f.history(listener, "search")[0]["id"] != entry {
		t.Fatal("another owner or activity category removed a search")
	}
	f.call(listener, "DELETE", "/v1/me/history/search/"+entry, nil, 204)
	if f.history(listener, "search")[0]["id"] == entry {
		t.Fatal("search still present")
	}
	f.call(listener, "DELETE", "/v1/me/history/search", nil, 204)
	if len(f.history(listener, "search")) != 0 {
		t.Fatal("clear failed")
	}
	f.sql("UPDATE engagement.history SET occurred_at=now()-interval '91 days' WHERE actor=$1", listener.account)
	if e := engagement.Cleanup(t.Context(), f.p); e != nil {
		t.Fatal(e)
	}
	f.number(0, "SELECT count(*) FROM engagement.history WHERE actor=$1", listener.account)
	f.sql("UPDATE music.song SET archived=true WHERE id=$1", song)
	w := f.send(listener, "GET", library+"?availability=unavailable", nil)
	if w.Code != 200 || !strings.Contains(w.Body.String(), song) || strings.Contains(w.Body.String(), "Music") {
		t.Fatal(w.Body.String())
	}
	f.call(listener, "DELETE", save, nil, 204)
	f.call(listener, "PUT", save, nil, 404)
}

func (f *fixture) card(m member, path string, width, height int) {
	f.Helper()
	w := f.send(m, "GET", path, nil)
	if w.Code != 200 || w.Header().Get("Content-Type") != "image/png" {
		f.Fatal(w.Body.String())
	}
	cfg, err := png.DecodeConfig(w.Body)
	if err != nil || cfg.Width != width || cfg.Height != height {
		f.Fatal(cfg, err)
	}
}

func TestEngagementConcurrencyAndRetention(t *testing.T) {
	f := install(t)
	fan, lead := f.user(false), f.user(false)
	second := f.session(fan.account)
	id := f.create(lead, "Artist "+random()[:8], f.school(f.user(true)))["artist_id"].(string)
	f.engage(true)
	path := library + "/follow/artist/" + id
	start := make(chan struct{})
	codes := make(chan int, 2)
	for _, device := range []member{fan, second} {
		go func() { <-start; codes <- f.send(device, "PUT", path, nil).Code }()
	}
	close(start)
	a, b := <-codes, <-codes
	if a != 204 || b != 204 {
		t.Fatal(a, b)
	}
	f.number(1, "SELECT count(*) FROM engagement.event WHERE actor=$1", fan.account)
	f.sql("UPDATE profiles.artist SET inactive_since=now() WHERE id=$1", id)
	f.call(fan, "PUT", path, nil, 204)
	if got := f.call(fan, "GET", library, nil, 200)["items"].([]any)[0].(jsonMap); got["available"] != false || got["name"] != nil {
		t.Fatal(got)
	}
	f.sql("UPDATE profiles.artist SET inactive_since=NULL WHERE id=$1", id)
	if got := f.call(fan, "GET", library, nil, 200)["items"].([]any)[0].(jsonMap); got["available"] != true {
		t.Fatal(got)
	}
	// Confirm the Lagos year boundary independently of the database time zone.
	f.sql("UPDATE engagement.event SET occurred_at='2025-12-31 22:59:59+00' WHERE actor=$1", fan.account)
	f.call(fan, "DELETE", path, nil, 204)
	f.call(fan, "PUT", path, nil, 204)
	f.number(2, "SELECT count(*) FROM engagement.annual WHERE actor=$1", fan.account)
	f.number(1, "SELECT count(*) FROM engagement.acquisition WHERE actor=$1", fan.account)
	f.sql("INSERT INTO engagement.relationship(actor,action,kind,target) SELECT $1,'like','song',gen_random_uuid()::text FROM generate_series(1,51)", fan.account)
	page := f.call(fan, "GET", library+"?sort=name", nil, 200)
	if len(page["items"].([]any)) != 50 || page["next_cursor"] == "" {
		t.Fatal("page one")
	}
	more := f.call(fan, "GET", library+"?sort=name&cursor="+page["next_cursor"].(string), nil, 200)
	if len(more["items"].([]any)) != 2 || more["next_cursor"] != "" {
		t.Fatal(more)
	}
	f.sql("UPDATE engagement.throttle SET attempts=30,bucket=date_trunc('minute',clock_timestamp()) WHERE actor=$1 AND action='follow'", fan.account)
	f.call(fan, "DELETE", path, nil, 429)
	f.number(1, "SELECT count(*) FROM engagement.relationship WHERE actor=$1 AND action='follow'", fan.account)
}
