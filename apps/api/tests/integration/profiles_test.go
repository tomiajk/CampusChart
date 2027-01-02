package integration

import (
	"bytes"
	"context"
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"image"
	"image/png"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"strings"
	"testing"
	"time"

	"campuscharts/api/internal/config"
	"campuscharts/api/internal/httpapi"
	"campuscharts/api/internal/identity"
	"campuscharts/api/internal/membership"
	"campuscharts/api/internal/modules"
	"campuscharts/api/internal/platform/database"
	"campuscharts/api/internal/profiles"
	"github.com/jackc/pgx/v5/pgxpool"
)

type jsonMap = map[string]any
type memory map[string][]byte

func (m memory) Object(_ context.Context, method, id string, data []byte) ([]byte, error) {
	switch method {
	case "PUT":
		m[id] = data
	case "DELETE":
		delete(m, id)
	}
	return m[id], nil
}

type fixture struct {
	*testing.T
	p     *pgxpool.Pool
	h     http.Handler
	key   []byte
	store memory
}
type member struct{ account, access string }

func random() string {
	var b [32]byte
	rand.Read(b[:])
	return base64.RawURLEncoding.EncodeToString(b[:])
}

func install(t *testing.T) *fixture {
	dsn := os.Getenv("TEST_DATABASE_URL")
	if dsn == "" {
		t.Skip("requires disposable database")
	}
	p, err := database.Open(t.Context(), dsn)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(p.Close)
	f := &fixture{T: t, p: p, key: []byte(random()[:32]), store: memory{}}
	f.routes(true)
	return f
}

func (f *fixture) routes(directory bool) {
	flags := modules.Set{modules.Fan: true, modules.Artist: true, modules.Directory: directory, modules.Membership: true, modules.Media: true}
	r := httpapi.New(slog.New(slog.DiscardHandler), flags.Public())
	g := identity.Protect(f.p, config.Identity{Key: f.key})
	membership.Register(r, f.p, g, flags)
	profiles.Register(r, f.p, g, flags, f.store)
	f.h = r
}

func (f *fixture) sql(q string, args ...any) {
	f.Helper()
	if _, e := f.p.Exec(f.Context(), q, args...); e != nil {
		f.Fatal(e)
	}
}

// Seed only the identity fixture. Every request still uses the production
// access-cookie checks and real SQL transactions.
func (f *fixture) user(staff bool) member {
	f.Helper()
	var m member
	if err := f.p.QueryRow(f.Context(), "INSERT INTO identity.account(email,staff,factor) VALUES($1,$2,$3) RETURNING id::text", strings.ToLower(random())+"@example.test", staff, []byte("test")).Scan(&m.account); err != nil {
		f.Fatal(err)
	}
	return f.session(m.account)
}

func (f *fixture) session(id string) member {
	access := random()
	h := hmac.New(sha256.New, f.key)
	h.Write([]byte("__Host-cc-access\x00" + access))
	f.sql("INSERT INTO identity.session(account_id,access_hash,refresh_hash,device,fresh_until) VALUES($1,$2,$3,'test',now()+interval '5 minutes')", id, h.Sum(nil), []byte(random()))
	return member{id, access}
}

func (f *fixture) send(m member, method, path string, in any) *httptest.ResponseRecorder {
	b, ok := in.([]byte)
	if !ok {
		b, _ = json.Marshal(in)
	}
	req := httptest.NewRequest(method, path, bytes.NewReader(b))
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("X-CC-Request", "1")
	req.AddCookie(&http.Cookie{Name: "__Host-cc-access", Value: m.access})
	w := httptest.NewRecorder()
	f.h.ServeHTTP(w, req)
	return w
}

func (f *fixture) call(m member, method, path string, in any, want int) jsonMap {
	f.Helper()
	w := f.send(m, method, path, in)
	if w.Code != want {
		f.Fatalf("%s %s got %d want %d: %s", method, path, w.Code, want, w.Body.String())
	}
	var body jsonMap
	if w.Body.Len() > 0 && w.Body.Bytes()[0] == '{' {
		if e := json.Unmarshal(w.Body.Bytes(), &body); e != nil {
			f.Fatal(e)
		}
	}
	return body
}

func (f *fixture) school(admin member) string {
	f.Helper()
	name := "Test " + random()[:9]
	return f.call(admin, "POST", "/v1/admin/institutions", jsonMap{"name": name, "initials": "TTI", "aliases": []string{"Alias" + name}, "kind": "polytechnic", "state": "Ondo", "departments": []jsonMap{{"faculty": "Science", "name": "Physics"}}}, 201)["id"].(string)
}

const artist = "/v1/me/profiles/artist"
const fan = "/v1/me/profiles/fan"

func (f *fixture) create(m member, name, id string) jsonMap {
	f.Helper()
	return f.call(m, "POST", artist, jsonMap{"version": 0, "username": name, "institution_id": id, "details": jsonMap{"primary_genre": "Soul", "full_name": "Owner", "biography": "Private later"}}, 201)
}

func TestProfiles(t *testing.T) {
	f := install(t)
	admin, a, b := f.user(true), f.user(false), f.user(false)
	school := f.school(admin)
	name := "Tóbi Grey " + random()[:6]
	original := f.create(a, name, school)
	id := original["artist_id"].(string)
	pub := "/v1/artists/" + id
	if len(original["privacy"].(jsonMap)) != 13 {
		t.Fatal("missing defaults")
	}
	get := func() jsonMap { return f.call(member{}, "GET", pub, nil, 200) }
	if body := get(); body["full_name"] != nil || body["username"] != name || body["biography"] == nil || body["country"] != "NG" {
		t.Fatal(body)
	}
	f.call(b, "PATCH", fan, jsonMap{"version": 0, "username": strings.ToUpper(name)}, 409)
	f.call(a, "PATCH", artist, jsonMap{"version": 1, "privacy": jsonMap{"full_name": true, "biography": false, "institution": false}}, 200)
	if body := get(); body["full_name"] != "Owner" || body["biography"] != nil || body["institution_id"] != nil {
		t.Fatal(body)
	}
	f.call(a, "PATCH", fan, jsonMap{"version": 1, "username": "Stale"}, 403)
	f.call(a, "PATCH", artist, jsonMap{"version": 1, "username": "Stale"}, 409)
	next := "D'Prince " + random()[:6]
	f.call(a, "PATCH", artist, jsonMap{"version": 2, "username": next, "privacy": jsonMap{"full_name": false}}, 200)
	f.call(a, "PATCH", artist, jsonMap{"version": 3, "username": next + "a"}, 409)
	f.call(b, "PATCH", fan, jsonMap{"version": 0, "username": name}, 409)
	oldPath := "/@" + url.PathEscape(name)
	w := f.send(member{}, "GET", oldPath, nil)
	if w.Code != 307 || w.Header().Get("Location") != "/@"+url.PathEscape(next) {
		t.Fatal(w.Code, w.Header())
	}
	if body := f.call(member{}, "GET", w.Header().Get("Location"), nil, 200); body["artist_id"] != id || body["full_name"] != nil {
		t.Fatal(body)
	}
	f.call(a, "DELETE", artist, nil, 204)
	f.call(member{}, "GET", oldPath, nil, 404)
	f.call(a, "POST", artist+"/reactivate", nil, 409)
	f.call(a, "GET", fan, nil, 200)
	f.sql("UPDATE profiles.artist SET inactive_since=now()-interval '720 hours' WHERE id=$1", id)
	f.call(a, "POST", artist+"/reactivate", nil, 204)
	f.sql("UPDATE profiles.previous_name SET release_at=now() WHERE account_id=$1", a.account)
	f.call(b, "PATCH", fan, jsonMap{"version": 0, "username": name}, 200)
	f.call(member{}, "GET", oldPath, nil, 404)
	f.call(member{}, "GET", fan, nil, 401)
	f.call(b, "POST", pub+"/reports", jsonMap{"category": "impersonation"}, 202)
	f.call(a, "PATCH", artist, jsonMap{"version": 5, "verified": true}, 400)
	f.call(b, "PATCH", "/v1/admin/artists/"+id, jsonMap{"version": 5, "action": "suspend"}, 403)
	f.call(admin, "PATCH", "/v1/admin/artists/"+id, jsonMap{"version": 5, "action": "suspend"}, 204)
	f.call(member{}, "GET", pub, nil, 404)
	review := f.call(admin, "GET", "/v1/admin/artists/"+id, nil, 200)
	if review["suspended"] != true || len(review) != 4 {
		t.Fatal(review)
	}
	f.call(admin, "PATCH", "/v1/admin/artists/"+id, jsonMap{"version": review["version"], "action": "reinstate"}, 204)
	get()
}

func TestMembership(t *testing.T) {
	f := install(t)
	admin, a := f.user(true), f.user(false)
	first, second := f.school(admin), f.school(admin)
	school := f.call(member{}, "GET", "/v1/institutions/"+first, nil, 200)
	alias := school["aliases"].([]any)[0].(string)
	results := f.call(member{}, "GET", "/v1/institutions?q="+url.QueryEscape(alias), nil, 200)
	if len(results["items"].([]any)) != 1 {
		t.Fatal("alias lookup")
	}
	f.call(a, "POST", "/v1/me/institution-requests", jsonMap{"name": "Missing college", "state": "Edo"}, 202)
	f.call(a, "PATCH", fan, jsonMap{"username": random()[:10], "version": 0, "country": "US"}, 422)
	f.call(a, "PATCH", fan, jsonMap{"username": random()[:10], "version": 0, "institution_id": first}, 200)
	f.routes(false)
	f.call(member{}, "GET", "/v1/institutions", nil, 404)
	body := f.call(a, "POST", artist, jsonMap{"version": 1, "institution_id": first, "details": jsonMap{"primary_genre": "Soul"}}, 201)
	id := body["artist_id"].(string)
	in := jsonMap{"version": 2, "institution_id": second}
	f.call(a, "POST", "/v1/me/transfers", in, 409)
	f.sql("UPDATE membership.period SET starts_at=now()-interval '2160 hours' WHERE artist_id=$1", id)
	f.call(a, "POST", "/v1/me/transfers", in, 200)
	f.call(a, "GET", fan, nil, 403)
	f.call(a, "PATCH", fan, jsonMap{"version": 3}, 403)
	var retained string
	if err := f.p.QueryRow(t.Context(), "SELECT affiliation::text FROM profiles.owner WHERE account_id=$1", a.account).Scan(&retained); err != nil || retained != first {
		t.Fatal("private affiliation changed")
	}
	if f.call(a, "GET", artist, nil, 200)["institution_id"] != second {
		t.Fatal("artist not moved")
	}
	_, e := f.p.Exec(t.Context(), "INSERT INTO membership.period(artist_id,institution_id) VALUES($1,$2)", id, first)
	if e == nil {
		t.Fatal("overlap admitted")
	}
	var closed bool
	if err := f.p.QueryRow(t.Context(), "SELECT ends_at IS NOT NULL FROM membership.period WHERE artist_id=$1 AND institution_id=$2", id, first).Scan(&closed); err != nil || !closed {
		t.Fatal("history")
	}
}

func TestLifecycle(t *testing.T) {
	f := install(t)
	admin, a := f.user(true), f.user(false)
	id := f.create(a, random()[:10], f.school(admin))["artist_id"].(string)
	f.sql("UPDATE identity.session SET fresh_until=NULL WHERE account_id=$1", a.account)
	f.call(a, "DELETE", "/v1/me", nil, 403)
	a = f.session(a.account)
	f.call(a, "DELETE", "/v1/me", nil, 202)
	f.call(member{}, "GET", "/v1/artists/"+id, nil, 404)
	f.call(a, "POST", "/v1/me/restore", nil, 401)
	a = f.session(a.account)
	f.call(a, "POST", "/v1/me/restore", nil, 204)
	if err := profiles.Cleanup(t.Context(), f.p); err != nil {
		t.Fatal(err)
	}
	f.call(member{}, "GET", "/v1/artists/"+id, nil, 200)
	f.call(a, "DELETE", "/v1/me", nil, 202)
	f.sql("UPDATE identity.deletion SET due_at=now() WHERE account_id=$1", a.account)
	a = f.session(a.account)
	f.call(a, "POST", "/v1/me/restore", nil, 409)
	if err := profiles.Cleanup(t.Context(), f.p); err != nil {
		t.Fatal(err)
	}
	f.call(a, "GET", fan, nil, 401)
	var done bool
	if e := f.p.QueryRow(t.Context(), "SELECT EXISTS(SELECT FROM profiles.cleanup WHERE artist_id=$1)", id).Scan(&done); e != nil || !done {
		t.Fatal("cleanup incomplete")
	}
}

func TestMedia(t *testing.T) {
	f := install(t)
	admin, a := f.user(true), f.user(false)
	f.create(a, random()[:10], f.school(admin))
	var b bytes.Buffer
	png.Encode(&b, image.NewRGBA(image.Rect(0, 0, 80, 50)))
	upload := func() string { return f.call(a, "POST", "/v1/me/media?kind=artist", b.Bytes(), 201)["id"].(string) }
	id := upload()
	f.call(a, "GET", "/v1/admin/media", nil, 403)
	f.call(a, "GET", "/v1/me/media?cursor="+strings.Repeat("a", 65), nil, 422)
	checkDraft := func(who member, path, state string) {
		t.Helper()
		items := f.call(who, "GET", path, nil, 200)["items"].([]any)
		for _, raw := range items {
			item := raw.(map[string]any)
			if item["id"] == id {
				if state == "" || item["state"] != state || item["kind"] != "artist" {
					t.Fatal("unexpected image in queue")
				}
				return
			}
		}
		if state != "" {
			t.Fatal("missing image in queue")
		}
	}
	checkDraft(admin, "/v1/me/media", "")
	f.call(admin, "GET", "/v1/admin/media/"+id, nil, 404)
	checkDraft(admin, "/v1/admin/media", "")
	checkDraft(a, "/v1/me/media", "approved")
	f.call(a, "PATCH", artist, jsonMap{"version": 1, "picture_id": id}, 200)
	checkDraft(a, "/v1/me/media", "")
	draft := upload()
	f.call(a, "DELETE", "/v1/me/media/"+draft, nil, 204)
	if err := profiles.CleanMedia(t.Context(), f.p, f.store); err != nil {
		t.Fatal(err)
	}
	w := f.send(member{}, "GET", "/v1/media/"+id, nil)
	cfg, format, e := image.DecodeConfig(w.Body)
	if w.Code != 200 || e != nil || format != "jpeg" || cfg.Width != cfg.Height || f.store[draft] != nil {
		t.Fatal("invalid derivative or cleanup")
	}
	f.call(a, "DELETE", "/v1/me", nil, 202)
	f.call(member{}, "GET", "/v1/media/"+id, nil, 404)
	f.sql("UPDATE identity.deletion SET due_at=now() WHERE account_id=$1", a.account)
	if err := profiles.Cleanup(t.Context(), f.p); err != nil {
		t.Fatal(err)
	}
	var pending bool
	if err := f.p.QueryRow(t.Context(), "SELECT media_completed_at IS NULL FROM profiles.cleanup WHERE account_id=$1", a.account).Scan(&pending); err != nil || !pending {
		t.Fatal("storage completion was premature")
	}
	if err := profiles.CleanMedia(t.Context(), f.p, f.store); err != nil || f.store[id] != nil {
		t.Fatal("storage cleanup", err)
	}
	if err := f.p.QueryRow(t.Context(), "SELECT media_completed_at IS NULL FROM profiles.cleanup WHERE account_id=$1", a.account).Scan(&pending); err != nil || pending {
		t.Fatal("cleanup checkpoint missing")
	}
}

func TestPrivateNameNeverRedirects(t *testing.T) {
	f := install(t)
	admin, a := f.user(true), f.user(false)
	private := random()[:12]
	f.call(a, "PATCH", fan, jsonMap{"version": 0, "username": private}, 200)
	f.call(a, "PATCH", fan, jsonMap{"version": 1, "username": random()[:12]}, 200)
	f.call(a, "POST", artist, jsonMap{"version": 2, "institution_id": f.school(admin), "details": jsonMap{"primary_genre": "Soul"}}, 201)
	f.call(member{}, "GET", "/@"+private, nil, 404)
}

func TestCompetingClaims(t *testing.T) {
	f := install(t)
	a, b := f.user(false), f.user(false)
	name := random()[:12]
	f.call(a, "PATCH", fan, jsonMap{"version": 0, "username": "sUPPORT"}, 409)
	done := make(chan int, 2)
	for _, m := range []member{a, b} {
		go func() { done <- f.send(m, "PATCH", fan, jsonMap{"version": 0, "username": name}).Code }()
	}
	x, y := <-done, <-done
	if !(x == 200 && y == 409 || x == 409 && y == 200) {
		t.Fatal(x, y)
	}
}

func TestInstitutionQueue(t *testing.T) {
	f := install(t)
	admin, a, b := f.user(true), f.user(false), f.user(false)
	const path = "/v1/admin/institutions"
	f.call(a, "GET", path, nil, 403)
	prefix := "College " + random()[:8] + " "
	f.sql("INSERT INTO membership.request(account_id,name,state) SELECT $1,$2::text||n,'Edo' FROM generate_series(1,27) n", a.account, prefix)
	f.call(b, "POST", "/v1/me/institution-requests", jsonMap{"name": strings.ToUpper(prefix + "1"), "state": "edo"}, 202)
	f.call(admin, "POST", path, jsonMap{"name": random()[:12], "initials": "TTI", "state": "Edo", "kind": "polytechnic", "aliases": []string{prefix + "27"}}, 201)
	cursor := ""
	seen := map[string]bool{}
	for {
		page := f.call(admin, "GET", path+"?cursor="+url.QueryEscape(cursor), nil, 200)
		items := page["items"].([]any)
		if len(items) > 25 {
			t.Fatal("oversized page")
		}
		for _, v := range items {
			item := v.(jsonMap)
			name := strings.ToLower(item["name"].(string))
			if len(item) != 2 || item["state"] == nil || seen[name+"|"+strings.ToLower(item["state"].(string))] {
				t.Fatal("duplicate or unexpected request fields")
			}
			seen[name+"|"+strings.ToLower(item["state"].(string))] = true
		}
		next := page["next_cursor"].(string)
		if next == "" {
			break
		}
		if next <= cursor {
			t.Fatal("cursor did not advance")
		}
		cursor = next
	}
	count := 0
	for k := range seen {
		if strings.HasPrefix(k, strings.ToLower(prefix)) {
			count++
		}
	}
	if count != 26 || seen[strings.ToLower(prefix+"27|Edo")] {
		t.Fatal("incorrect grouping or alias resolution", count)
	}
}

func TestInactiveArtistCampusRetirement(t *testing.T) {
	f := install(t)
	admin, a := f.user(true), f.user(false)
	first, second := f.school(admin), f.school(admin)
	id := f.create(a, random()[:10], first)["artist_id"].(string)
	f.sql("UPDATE membership.period SET starts_at=now()-interval '100 days' WHERE artist_id=$1", id)
	f.call(a, "DELETE", artist, nil, 204)
	f.sql("UPDATE profiles.artist SET inactive_since=now()-interval '31 days' WHERE id=$1", id)
	transfer := jsonMap{"version": 2, "institution_id": second}
	f.call(a, "POST", "/v1/me/transfers", transfer, 404)
	f.call(admin, "DELETE", "/v1/admin/institutions/"+first, nil, 204)
	f.call(a, "POST", artist+"/reactivate", nil, 409)
	f.call(a, "POST", "/v1/me/transfers", transfer, 200)
	f.call(a, "POST", artist+"/reactivate", nil, 204)
	if got := f.call(a, "GET", artist, nil, 200); got["artist_id"] != id || got["institution_id"] != second {
		t.Fatal("reactivation lost membership")
	}
}

func TestPeriodSnapshot(t *testing.T) {
	f := install(t)
	admin, a := f.user(true), f.user(false)
	first, second := f.school(admin), f.school(admin)
	id := f.create(a, random()[:10], first)["artist_id"].(string)
	f.sql("UPDATE membership.period SET starts_at=now()-interval '100 days' WHERE artist_id=$1", id)
	f.call(a, "POST", "/v1/me/transfers", jsonMap{"version": 1, "institution_id": second}, 200)
	f.call(admin, "DELETE", "/v1/admin/institutions/"+first, nil, 204)
	f.call(a, "GET", "/v1/institutions/"+first, nil, 404)
	tx, e := f.p.Begin(t.Context())
	if e != nil {
		t.Fatal(e)
	}
	defer tx.Rollback(t.Context())
	var boundary time.Time
	if e = tx.QueryRow(t.Context(), "SELECT ends_at FROM membership.period WHERE artist_id=$1 AND institution_id=$2", id, first).Scan(&boundary); e != nil {
		t.Fatal(e)
	}
	for at, want := range map[time.Time]string{boundary.Add(-time.Second): first, boundary: second} {
		got, e := membership.At(t.Context(), tx, id, at)
		if e != nil || got != want {
			t.Fatal("wrong historical institution", got, e)
		}
	}
}
