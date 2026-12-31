package integration

import (
	"bytes"
	"context"
	"image"
	"image/png"
	"log/slog"
	"strings"
	"testing"
	"time"

	"campuscharts/api/internal/config"
	"campuscharts/api/internal/httpapi"
	"campuscharts/api/internal/identity"
	"campuscharts/api/internal/modules"
	"campuscharts/api/internal/music"
)

func (m memory) MusicObject(ctx context.Context, method, id string, data []byte) ([]byte, error) {
	return m.Object(ctx, method, id, data)
}

func (f *fixture) musicRoutes(submit bool) {
	flags := modules.Set{modules.Music: true, modules.Drafts: true, modules.Submissions: submit, modules.Artwork: true, modules.Review: true, modules.Scheduling: true}
	r := httpapi.New(slog.New(slog.DiscardHandler), flags.Public())
	music.Register(r, f.p, identity.Protect(f.p, config.Identity{Key: f.key}), flags, f.store)
	f.h = r
}
func TestMusic(t *testing.T) {
	f := install(t)
	staff, owner, guest, fan := f.user(true), f.user(true), f.user(false), f.user(false)
	campus := f.school(staff)
	f.create(owner, "Lead "+random()[:8], campus)
	other := f.create(guest, "Guest "+random()[:8], f.school(staff))["artist_id"]
	f.musicRoutes(true)
	f.call(fan, "POST", "/v1/me/songs", jsonMap{}, 403)
	f.call(member{}, "GET", "/v1/music/terms", nil, 200)
	f.call(owner, "POST", "/v1/me/artwork", []byte("invalid"), 422)
	var buf bytes.Buffer
	if err := png.Encode(&buf, image.NewRGBA(image.Rect(0, 0, 1000, 1000))); err != nil {
		t.Fatal(err)
	}
	art := f.call(owner, "POST", "/v1/me/artwork", buf.Bytes(), 201)["id"]
	req := jsonMap{"request_id": owner.account}
	id := f.call(owner, "POST", "/v1/me/songs", req, 201)["id"].(string)
	if f.call(owner, "POST", "/v1/me/songs", req, 200)["id"] != id {
		t.Fatal("duplicate create")
	}
	path := "/v1/me/songs/" + id
	pub := "/v1/songs/" + id
	f.call(guest, "GET", path, nil, 404)
	f.call(owner, "GET", "/v1/me/songs", nil, 200)
	f.call(owner, "GET", path, nil, 200)
	f.call(owner, "POST", path+"/submit", jsonMap{"version": 1, "declaration": "v1"}, 422)
	var lang int
	if err := f.p.QueryRow(t.Context(), "SELECT id FROM music.term WHERE name='English'").Scan(&lang); err != nil {
		t.Fatal(err)
	}
	data := jsonMap{"title": "Harmony", "genres": []int{1}, "languages": []int{lang}, "explicit": false, "release_date": "2025-01-01", "copyright_owner": "Private Rights", "version_type": "original", "artwork_id": art, "credits": []jsonMap{{"role": "primary", "artist_id": other}, {"role": "featured", "name": "Text credit"}}}
	edit := func(v int) { t.Helper(); f.call(owner, "PATCH", path, jsonMap{"version": v, "metadata": data}, 200) }
	submit := func(v int, want int) jsonMap {
		t.Helper()
		return f.call(owner, "POST", path+"/submit", jsonMap{"version": v, "declaration": "v1"}, want)
	}
	edit(1)
	submit(2, 409)
	f.call(guest, "GET", "/v1/me/music-invitations", nil, 200)
	f.call(guest, "POST", "/v1/me/music-invitations/"+id, jsonMap{"version": 2, "accept": true}, 200)
	sub := submit(3, 200)["submission_id"].(string)
	review := "/v1/staff/submissions/" + sub
	f.call(guest, "GET", review, nil, 403)
	f.call(staff, "GET", "/v1/staff/submissions", nil, 200)
	duplicate := f.call(owner, "POST", "/v1/me/songs", jsonMap{"request_id": guest.account, "metadata": jsonMap{"title": "Harmony"}}, 201)["id"].(string)
	if w := f.send(staff, "GET", review, nil); w.Code != 200 || !strings.Contains(w.Body.String(), duplicate) {
		t.Fatal("duplicate missing", w.Body.String())
	}
	f.call(owner, "DELETE", "/v1/me/songs/"+duplicate, jsonMap{"version": 1}, 204)
	f.call(staff, "GET", review+"/artwork", nil, 200)
	f.call(owner, "POST", review+"/decisions", jsonMap{"version": 4, "decision": "approve"}, 403)
	f.call(staff, "POST", review+"/start", jsonMap{"version": 4}, 200)
	f.call(member{}, "GET", pub, nil, 404)
	f.call(staff, "POST", review+"/decisions", jsonMap{"version": 5, "decision": "approve"}, 200)
	f.call(staff, "POST", review+"/decisions", jsonMap{"version": 5, "decision": "approve"}, 409)
	f.call(member{}, "GET", pub+"/artwork?size=64", nil, 200)
	var n int
	if err := f.p.QueryRow(t.Context(), "SELECT count(*) FROM music.campus WHERE song=$1", id).Scan(&n); err != nil || n != 2 {
		t.Fatal(n, err)
	}
	if w := f.send(member{}, "GET", "/v1/songs?q=Harmony&campus="+campus, nil); w.Code != 200 || !strings.Contains(w.Body.String(), id) || strings.Contains(w.Body.String(), "Private Rights") {
		t.Fatal(w.Body.String())
	}
	data["title"] = "Revision"
	delete(data, "credits")
	edit(6)
	f.musicRoutes(false)
	submit(7, 404)
	if got := f.call(member{}, "GET", pub, nil, 200)["metadata"].(jsonMap)["title"]; got != "Harmony" {
		t.Fatal(got)
	}
	f.musicRoutes(true)
	sub = submit(7, 200)["submission_id"].(string)
	f.call(owner, "POST", "/v1/me/submissions/"+sub+"/withdraw", jsonMap{"version": 8}, 200)
	next := submit(9, 200)["submission_id"].(string)
	f.call(staff, "POST", "/v1/staff/submissions/"+sub+"/decisions", jsonMap{"version": 10, "decision": "approve"}, 409)
	decide := "/v1/staff/submissions/" + next + "/decisions"
	f.call(staff, "POST", decide, jsonMap{"version": 10, "decision": "rejected"}, 422)
	f.call(staff, "POST", decide, jsonMap{"version": 10, "decision": "approve", "publish_at": time.Now().Add(181 * 24 * time.Hour)}, 422)
	f.call(staff, "POST", decide, jsonMap{"version": 10, "decision": "approve", "publish_at": time.Now().Add(time.Hour)}, 200)
	run := func() {
		t.Helper()
		if err := music.PublishDue(t.Context(), f.p); err != nil {
			t.Fatal(err)
		}
	}
	run()
	if got := f.call(member{}, "GET", pub, nil, 200)["metadata"].(jsonMap)["title"]; got != "Harmony" {
		t.Fatal(got)
	}
	f.sql("UPDATE music.submission SET publish_at=now()-interval '1 minute' WHERE id=$1", next)
	run()
	run()
	if got := f.call(member{}, "GET", pub, nil, 200)["metadata"].(jsonMap)["title"]; got != "Revision" {
		t.Fatal(got)
	}
	f.call(owner, "POST", path+"/archive", jsonMap{"version": 12}, 200)
	f.call(member{}, "GET", pub, nil, 404)
	f.call(member{}, "GET", pub+"/artwork", nil, 404)
	f.call(owner, "POST", path+"/restore", jsonMap{"version": 13}, 200)
	f.call(member{}, "GET", pub, nil, 200)
	if err := f.p.QueryRow(t.Context(), "SELECT count(*) FROM music.event WHERE song=$1 AND kind='ReleasePublished'", id).Scan(&n); err != nil || n != 2 {
		t.Fatal(n, err)
	}
	f.routes(true)
	f.call(owner, "DELETE", artist, nil, 204)
	f.sql("UPDATE profiles.artist SET inactive_since=now()-interval '31 days' WHERE account_id=$1", owner.account)
	f.call(owner, "POST", artist+"/reactivate", nil, 204)
	f.musicRoutes(true)
	f.call(member{}, "GET", pub, nil, 404)
	f.call(owner, "POST", path+"/restore", jsonMap{"version": 15}, 200)
}

func TestMusicExpiryAndFeedback(t *testing.T) {
	f := install(t)
	staff, m := f.user(true), f.user(false)
	lead := f.create(m, "Artist "+random()[:8], f.school(staff))["artist_id"]
	f.musicRoutes(true)
	makeSong := func(request string) string {
		t.Helper()
		return f.call(m, "POST", "/v1/me/songs", jsonMap{"request_id": request}, 201)["id"].(string)
	}
	id := makeSong(m.account)
	f.sql("INSERT INTO music.quota(artist,drafts) VALUES($1,1)", lead)
	f.call(m, "POST", "/v1/me/songs", jsonMap{"request_id": staff.account}, 429)
	f.sql("UPDATE music.song SET updated_at=now()-interval '181 days' WHERE id=$1", id)
	expire := func() {
		t.Helper()
		if err := music.ExpireDrafts(t.Context(), f.p); err != nil {
			t.Fatal(err)
		}
	}
	expire()
	expire()
	path := "/v1/me/songs/" + id
	if f.call(m, "GET", path, nil, 200)["warned_at"] == nil {
		t.Fatal("missing warning")
	}
	f.sql("UPDATE music.song SET warned_at=now()-interval '15 days' WHERE id=$1", id)
	expire()
	f.call(m, "GET", path, nil, 404)
	id = makeSong(staff.account)
	path = "/v1/me/songs/" + id
	var lang int
	if err := f.p.QueryRow(t.Context(), "SELECT id FROM music.term WHERE name='English'").Scan(&lang); err != nil {
		t.Fatal(err)
	}
	data := jsonMap{"title": "Test", "genres": []int{1}, "languages": []int{lang}, "explicit": false, "release_date": "2025-01-01", "copyright_owner": "Independent", "version_type": "original"}
	f.call(m, "PATCH", path, jsonMap{"version": 1, "metadata": data}, 200)
	sub := f.call(m, "POST", path+"/submit", jsonMap{"version": 2, "declaration": "v1"}, 200)["submission_id"].(string)
	review := "/v1/staff/submissions/" + sub + "/decisions"
	f.call(staff, "POST", review, jsonMap{"version": 3, "decision": "approve"}, 409)
	f.call(staff, "POST", review, jsonMap{"version": 3, "decision": "changes_requested", "reason": "Add artwork"}, 200)
	if w := f.send(m, "GET", path, nil); !strings.Contains(w.Body.String(), "Add artwork") {
		t.Fatal(w.Body.String())
	}
	f.sql("INSERT INTO music.artwork(id,artist,created_at) VALUES($1,$2,now()-interval '25 hours')", m.account, lead)
	f.store[m.account+"/original"] = []byte("partial")
	if err := music.CleanArtwork(t.Context(), f.p, f.store); err != nil || len(f.store) != 0 {
		t.Fatal(err)
	}
}

func TestMusicConcurrentEdits(t *testing.T) {
	f := install(t)
	owner := f.user(false)
	f.create(owner, "Writer "+random()[:8], f.school(f.user(true)))
	second := f.session(owner.account)
	f.musicRoutes(true)
	song := f.call(owner, "POST", "/v1/me/songs", jsonMap{"request_id": owner.account}, 201)["id"].(string)
	path := "/v1/me/songs/" + song
	// Start both sessions from the same observed version. Keep assertions on
	// the test goroutine so both requests finish before the pool is closed.
	start := make(chan struct{})
	codes := make(chan int, 2)
	for i, session := range []member{owner, second} {
		go func() {
			<-start
			codes <- f.send(session, "PATCH", path, jsonMap{"version": 1, "metadata": jsonMap{"title": []string{"First", "Second"}[i]}}).Code
		}()
	}
	close(start)
	got := map[int]int{}
	got[<-codes]++
	got[<-codes]++
	if got[200] != 1 || got[409] != 1 {
		t.Fatal(got)
	}
	var count int
	if err := f.p.QueryRow(t.Context(), "SELECT count(*) FROM music.revision WHERE song=$1", song).Scan(&count); err != nil || count != 2 {
		t.Fatal(count, err)
	}
}
