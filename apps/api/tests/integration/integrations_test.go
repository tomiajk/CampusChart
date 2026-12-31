package integration

import (
	"context"
	"errors"
	"log/slog"
	"strings"
	"testing"
	"time"

	"campuscharts/api/internal/config"
	"campuscharts/api/internal/httpapi"
	"campuscharts/api/internal/identity"
	"campuscharts/api/internal/integrations"
	"campuscharts/api/internal/modules"
	"campuscharts/api/internal/profiles"
	"golang.org/x/oauth2"
)

type providerStub struct {
	verifier               string
	exchanges, revocations int
	offline                bool
}

func (p *providerStub) Authorize(state, v string) string {
	p.verifier = v
	return "https://provider.test/?state=" + state
}
func (p *providerStub) Exchange(_ context.Context, code, v, want string) (*oauth2.Token, string, error) {
	p.exchanges++
	if code != "ok" || v != p.verifier {
		return nil, "", errors.New("invalid proof")
	}
	return &oauth2.Token{AccessToken: "hidden-access", RefreshToken: "hidden-refresh", Expiry: time.Now().Add(time.Hour)}, want, nil
}
func (p *providerStub) Preview(context.Context, *oauth2.Token, string, string) (string, error) {
	return "Track", nil
}
func (p *providerStub) Revoke(context.Context, *oauth2.Token) error {
	p.revocations++
	if p.offline {
		return errors.New("offline")
	}
	return nil
}

func (p *providerStub) Observe(_ context.Context, t *oauth2.Token, _, _ string) (integrations.Counts, *oauth2.Token, error) {
	if p.offline {
		return integrations.Counts{}, nil, errors.New("unavailable")
	}
	zero := uint64(0)
	return integrations.Counts{Views: &zero}, t, nil
}

func (f *fixture) providerRoutes(p *providerStub, c config.Providers, youtube bool) {
	flags := modules.Set{modules.Music: true, modules.SongLinks: true, modules.Claims: true, modules.ProfileLinks: true, modules.Artist: true, modules.Connections: youtube, modules.Analytics: youtube, modules.ManualRefresh: youtube, modules.Imports: youtube, modules.YouTube: youtube}
	r := httpapi.New(slog.New(slog.DiscardHandler), flags.Public())
	guard := identity.Protect(f.p, config.Identity{Key: f.key})
	profiles.Register(r, f.p, guard, flags, f.store)
	integrations.Register(r, f.p, guard, flags, c, p)
	f.h = r
}
func TestProviderWorkflow(t *testing.T) {
	f := install(t)
	admin, lead, fan := f.user(true), f.user(true), f.user(false)
	creator := f.create(lead, "Artist "+random()[:8], f.school(admin))["artist_id"].(string)
	f.musicRoutes(true)
	song := func(key string) string {
		return f.call(lead, "POST", "/v1/me/songs", jsonMap{"request_id": key}, 201)["id"].(string)
	}
	id, other := song(lead.account), song(admin.account)
	p := &providerStub{}
	cfg := config.Providers{Key: []byte(random()[:32])}
	f.providerRoutes(p, cfg, true)
	f.call(lead, "PATCH", artist, jsonMap{"version": 1, "details": jsonMap{"streaming_links": jsonMap{"youtube": "https://youtube.com/watch?v=abc123def45"}}}, 422)
	f.call(lead, "PATCH", artist, jsonMap{"version": 1, "details": jsonMap{"streaming_links": jsonMap{"youtube": "https://youtube.com/@band?utm_source=x"}}}, 200)
	if w := f.send(member{}, "GET", "/v1/artists/"+creator, nil); !strings.Contains(w.Body.String(), "www.youtube.com/@band") || strings.Contains(w.Body.String(), "utm_source") {
		t.Fatal(w.Body.String())
	}
	links := "/v1/me/songs/" + id + "/links"
	pub := "/v1/songs/" + id + "/links"
	video := random()[:11]
	raw := jsonMap{"url": "https://youtu.be/" + video + "?si=remove"}
	f.call(fan, "POST", links+"/preview", raw, 403)
	f.call(lead, "POST", links+"/preview", jsonMap{"url": "https://youtube.com.evil.test/watch?v=" + video}, 422)
	claim := func(song string) string {
		base := "/v1/me/songs/" + song + "/links"
		id := f.call(lead, "POST", base+"/preview", raw, 201)["claim_id"].(string)
		f.call(lead, "POST", base, jsonMap{"claim_id": id}, 422)
		in := jsonMap{"claim_id": id, "declaration": true}
		f.call(lead, "POST", base, in, 204)
		f.call(lead, "POST", base, in, 409)
		return id
	}
	first := claim(id)
	f.call(lead, "GET", links, nil, 200)
	f.call(fan, "GET", "/v1/staff/links", nil, 403)
	f.call(admin, "GET", "/v1/staff/links", nil, 200)
	review := "/v1/staff/links/" + first + "/decisions"
	approve := jsonMap{"decision": "confirmed", "version": 2, "reason": "Public artist recording"}
	f.call(lead, "POST", review, approve, 403)
	f.call(admin, "POST", review, approve, 204)
	f.call(admin, "POST", review, approve, 409)
	f.call(admin, "POST", "/v1/staff/links/"+claim(other)+"/decisions", approve, 409)
	f.call(member{}, "GET", pub, nil, 404)
	// Only M05 can open the public visibility gate. Seed its published snapshot
	// here to isolate M06 from the detailed review tests in music_test.go.
	f.sql("INSERT INTO music.submission(song,num,declaration,state,published_at) VALUES($1,1,'v1','published',now())", id)
	f.sql("INSERT INTO music.review(submission,reviewer,decision,reason) SELECT id,$2,'approve','fixture' FROM music.submission WHERE song=$1", id, admin.account)
	f.sql("UPDATE music.song SET published=1 WHERE id=$1", id)
	f.call(lead, "POST", "/v1/me/links/"+first+"/prefer", jsonMap{"version": 3}, 204)
	visible := func(want bool) {
		t.Helper()
		w := f.send(member{}, "GET", pub, nil)
		if w.Code != 200 || strings.Contains(w.Body.String(), video) != want || strings.Contains(w.Body.String(), "si=remove") {
			t.Fatal(w.Body.String())
		}
	}
	visible(true)
	f.providerRoutes(p, cfg, false)
	visible(false)
	f.providerRoutes(p, cfg, true)
	visible(true)
	f.call(fan, "POST", "/v1/links/"+first+"/reports", jsonMap{"category": "broken"}, 204)

	base := "/v1/me/connections/youtube"
	ch := "UC" + random()[:22]
	begin := func() string {
		auth := f.call(lead, "POST", base, jsonMap{"channel_id": ch}, 200)["authorization_url"].(string)
		return "/v1/connections/youtube/callback?state=" + strings.Split(auth, "state=")[1]
	}
	denied := begin()
	f.call(lead, "GET", denied+"&error=access_denied", nil, 403)
	f.call(lead, "GET", denied+"&code=ok", nil, 409)
	callback := begin() + "&code=ok"
	connected := f.call(lead, "GET", callback, nil, 200)["connection_id"].(string)
	f.call(lead, "GET", callback, nil, 409)
	if p.exchanges != 1 {
		t.Fatal("callback replayed")
	}
	if w := f.send(lead, "GET", "/v1/me/connections", nil); w.Code != 200 || strings.Contains(w.Body.String(), "hidden") || !strings.Contains(w.Body.String(), ch) {
		t.Fatal(w.Body.String())
	}
	input := jsonMap{"connection_id": connected, "video_id": video}
	f.call(lead, "POST", base+"/preview", input, 200)
	analytics := "/v1/me/links/" + first + "/analytics"
	refresh := "/v1/me/links/" + first + "/refresh"
	f.call(lead, "POST", analytics, input, 204)
	f.call(lead, "POST", analytics, input, 409)
	sync := func() {
		t.Helper()
		if err := integrations.Sync(t.Context(), f.p, cfg, p); err != nil {
			t.Fatal(err)
		}
	}
	sync()
	stats := f.call(lead, "GET", analytics, nil, 200)
	if stats["views"] != float64(0) || stats["likes"] != nil || stats["status"] != "current" {
		t.Fatal(stats)
	}
	f.call(fan, "GET", analytics, nil, 403)
	f.call(lead, "POST", refresh, nil, 204)
	f.call(lead, "POST", refresh, nil, 429)
	p.offline = true
	sync()
	failed := f.call(lead, "GET", analytics, nil, 200)
	if failed["status"] != "temporarily_unavailable" || failed["succeeded_at"] != stats["succeeded_at"] {
		t.Fatal(failed)
	}
	p.offline = false
	f.sql("UPDATE integrations.connection SET expires=now()-interval '1 hour' WHERE id=$1", connected)
	f.call(lead, "POST", base+"/preview", input, 409)
	f.providerRoutes(p, cfg, false)
	f.call(lead, "DELETE", base, input, 204)
	f.providerRoutes(p, cfg, true)
	f.call(lead, "GET", analytics, nil, 404)
	sync()
	f.call(lead, "POST", base+"/preview", input, 404)
	p.offline = true
	if err := integrations.Revoke(t.Context(), f.p, cfg, p); err == nil {
		t.Fatal("provider outage ignored")
	}
	visible(true)
	f.sql("UPDATE integrations.revocation SET due=now() WHERE id=$1", connected)
	p.offline = false
	for range 2 {
		if err := integrations.Revoke(t.Context(), f.p, cfg, p); err != nil {
			t.Fatal(err)
		}
	}
	if p.revocations != 2 {
		t.Fatal(p.revocations)
	}
	f.call(admin, "POST", review, jsonMap{"version": 4, "decision": "unavailable", "reason": "Removed"}, 204)
	visible(false)
	f.call(lead, "DELETE", "/v1/me/links/"+first, jsonMap{"version": 5}, 204)
}
