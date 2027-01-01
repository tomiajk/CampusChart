package identity

import (
	"context"
	"encoding/json"
	"fmt"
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
	"campuscharts/api/internal/modules"
	"campuscharts/api/internal/platform/database"
	"github.com/pquerna/otp"
	"github.com/pquerna/otp/totp"
)

// All destinations use reserved example domains. Only the loopback fake
// gateway receives test messages. No production delivery secrets are needed.
type fixture struct {
	*testing.T
	*service
	handler http.Handler
	address string
	cookies []*http.Cookie
	peer    string
}

func newFixture(t *testing.T) *fixture {
	t.Helper()
	dsn := os.Getenv("TEST_DATABASE_URL")
	if dsn == "" {
		t.Skip("requires disposable migrated database")
	}
	p, err := database.Open(t.Context(), dsn)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(p.Close)
	enabled := modules.Set{modules.Email: true, modules.Signup: true, modules.Phone: true, modules.Recovery: true, modules.Delivery: true}
	c := config.Identity{Key: make([]byte, 32)}
	s := newService(p, c, enabled)
	r := httpapi.New(slog.New(slog.DiscardHandler), enabled.Public())
	Register(r, p, c, enabled)
	return &fixture{T: t, service: s, handler: r, address: strings.ToLower(token()) + "@example.test", peer: token() + ":1234"}
}

func (f *fixture) call(method, path string, input any, cookies []*http.Cookie) *httptest.ResponseRecorder {
	b, _ := json.Marshal(input)
	req := httptest.NewRequest(method, "/v1/"+path, strings.NewReader(string(b)))
	req.RemoteAddr = f.peer
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("X-CC-Request", "1")
	for _, c := range cookies {
		req.AddCookie(c)
	}
	w := httptest.NewRecorder()
	f.handler.ServeHTTP(w, req)
	return w
}

func (f *fixture) check(w *httptest.ResponseRecorder, want int) object {
	f.Helper()
	if w.Code != want {
		f.Fatalf("got %d want %d", w.Code, want)
	}
	var d object
	if w.Body.Len() > 0 && w.Body.Bytes()[0] == '{' {
		if err := json.Unmarshal(w.Body.Bytes(), &d); err != nil {
			f.Fatal(err)
		}
	}
	return d
}

func (f *fixture) post(path string, v any, want int) object {
	f.Helper()
	w := f.call("POST", path, v, f.cookies)
	d := f.check(w, want)
	if cs := w.Result().Cookies(); len(cs) > 0 {
		for _, c := range cs {
			if !c.HttpOnly || !c.Secure || c.SameSite != http.SameSiteLaxMode || c.Path != "/" {
				f.Fatal("unsafe cookie")
			}
		}
		f.cookies = cs
	}
	return d
}

func (f *fixture) sql(q string, args ...any) {
	f.Helper()
	if _, err := f.pool.Exec(f.Context(), q, args...); err != nil {
		f.Fatal(err)
	}
}

func (f *fixture) challengeFor(p, target string) verification {
	f.Helper()
	path := "auth/challenges"
	if strings.HasPrefix(p, "recover_") {
		path = "auth/recovery"
	}
	d := f.post(path, challengeRequest{p, target}, 202)
	return f.readCode(p, d)
}

func (f *fixture) readCode(p string, d object) verification {
	f.Helper()
	id := d["challenge_id"].(string)
	var b []byte
	if err := f.pool.QueryRow(f.Context(), "SELECT payload FROM identity.delivery WHERE challenge_id=$1", id).Scan(&b); err != nil {
		f.Fatal(err)
	}
	raw, err := f.open("delivery", b)
	if err != nil {
		f.Fatal(err)
	}
	var m message
	if json.Unmarshal(raw, &m) != nil || m.Event != p || len(m.Code) != 6 {
		f.Fatal("invalid code delivery")
	}
	return verification{ID: id, Code: m.Code, Purpose: p}
}

func (f *fixture) advance(target string) {
	f.sql("UPDATE identity.challenge SET created_at=now()-interval '2 hours' WHERE target=$1", target)
}

func (f *fixture) login() object {
	f.Helper()
	f.advance(f.address)
	v := f.challengeFor("login", f.address)
	return f.post("auth/verify", v, 200)
}

func (f *fixture) fresh() {
	f.Helper()
	f.advance(f.address)
	v := f.challengeFor("reauth", "")
	f.post("auth/verify", v, 204)
}

// Synchronize two requests at the HTTP boundary, with the same original proof.
func (f *fixture) race(path string, input any) *httptest.ResponseRecorder {
	f.Helper()
	out := make(chan *httptest.ResponseRecorder, 2)
	start := make(chan struct{})
	for range 2 {
		go func() { <-start; out <- f.call("POST", path, input, f.cookies) }()
	}
	close(start)
	a, b := <-out, <-out
	if a.Code != 200 {
		a, b = b, a
	}
	f.check(a, 200)
	f.check(b, 401)
	return a
}

func TestChallengeLimits(t *testing.T) {
	f := newFixture(t)
	original := f.challengeFor("login", f.address)
	f.post("auth/challenges", challengeRequest{"login", f.address}, 429)
	for range 4 {
		f.sql("UPDATE identity.challenge SET created_at=created_at-interval '61 seconds' WHERE target=$1", f.address)
		f.challengeFor("login", f.address)
	}
	f.sql("UPDATE identity.challenge SET created_at=created_at-interval '61 seconds' WHERE target=$1", f.address)
	f.post("auth/challenges", challengeRequest{"login", f.address}, 429)
	f.post("auth/verify", original, 401)
	f.advance(f.address)
	v := f.challengeFor("login", f.address)
	wrong := v
	wrong.Code = "invalid"
	for range 5 {
		f.post("auth/verify", wrong, 401)
	}
	f.post("auth/verify", v, 401)
	f.advance(f.address)
	v = f.challengeFor("login", f.address)
	f.sql("UPDATE identity.challenge SET expires_at=now() WHERE id=$1", v.ID)
	f.post("auth/verify", v, 401)
}

func TestSessionLifecycle(t *testing.T) {
	f := newFixture(t)
	v := f.challengeFor("login", f.address)
	other := v
	other.Purpose = "recover_email"
	f.post("auth/verify", other, 401)
	w := f.race("auth/verify", v)
	f.cookies = w.Result().Cookies()
	var count int
	if err := f.pool.QueryRow(t.Context(), "SELECT count(*) FROM identity.activation JOIN identity.account ON account_id=id WHERE email=$1", f.address).Scan(&count); err != nil || count != 1 {
		t.Fatal("activation", count, err)
	}
	old := f.cookies
	f.cookies = f.race("auth/refresh", nil).Result().Cookies()
	f.check(f.call("GET", "me/sessions", nil, old), 401)
	f.check(f.call("GET", "me/sessions", nil, f.cookies), 200)
	f.post("auth/refresh", nil, 200)
	f.post("auth/logout", nil, 204)
	f.check(f.call("GET", "me/sessions", nil, old), 401)
	for _, column := range []string{"access_until=now()", "last_used=now()-interval '720 hours'", "expires_at=now()"} {
		d := f.login()
		f.sql("UPDATE identity.session SET "+column+" WHERE id=$1", d["session_id"])
		f.check(f.call("GET", "me/sessions", nil, f.cookies), 401)
		if strings.HasPrefix(column, "access") {
			f.post("auth/refresh", nil, 200)
		} else {
			f.post("auth/refresh", nil, 401)
		}
	}
}

func TestDeviceLimit(t *testing.T) {
	f := newFixture(t)
	first := f.login()
	original := f.cookies
	for range 4 {
		f.login()
	}
	f.advance(f.address)
	v := f.challengeFor("login", f.address)
	prompt := f.post("auth/verify", v, 409)
	if len(prompt["sessions"].([]any)) != 5 {
		t.Fatal("device count")
	}
	f.check(f.call("GET", "me/sessions", nil, original), 200)
	f.post("auth/continue", object{"proof": prompt["proof"], "replace": first["session_id"]}, 200)
	f.check(f.call("GET", "me/sessions", nil, original), 401)
	f.check(f.call("DELETE", "me/sessions", nil, f.cookies), 204)
	f.post("auth/refresh", nil, 401)
}

func TestContactsAndRecovery(t *testing.T) {
	f := newFixture(t)
	f.login()
	f.post("auth/challenges", challengeRequest{"phone", "+15550101010"}, 403)
	f.fresh()
	phone := fmt.Sprintf("+1%014d", time.Now().UnixNano()%100000000000000)
	v := f.challengeFor("phone", phone)
	f.post("auth/verify", v, 204)
	old := f.cookies
	f.advance(phone)
	rec := f.challengeFor("recover_phone", phone)
	rec.NewEmail = strings.ToLower(token()) + "@example.test"
	replacement := f.readCode("replacement", f.post("auth/verify", rec, 202))
	f.check(f.call("GET", "me/sessions", nil, old), 200)
	d := f.post("auth/verify", replacement, 200)
	f.check(f.call("GET", "me/sessions", nil, old), 401)
	f.check(f.call("POST", "auth/refresh", nil, old), 401)
	f.address = rec.NewEmail
	f.advance(f.address)
	v = f.challengeFor("recover_email", f.address)
	if f.post("auth/verify", v, 200)["account_id"] != d["account_id"] {
		t.Fatal("changed owner")
	}
	f.post("auth/recovery", challengeRequest{"manual", f.address}, 202)
}

func TestFactor(t *testing.T) {
	f := newFixture(t)
	f.login()
	f.fresh()
	setup := f.post("me/factor", nil, 200)
	key, err := otp.NewKeyFromURL(setup["uri"].(string))
	if err != nil {
		t.Fatal(err)
	}
	code, err := totp.GenerateCode(key.Secret(), time.Now())
	if err != nil {
		t.Fatal(err)
	}
	codes := f.post("me/factor/confirm", confirmation{setup["proof"].(string), code}, 200)["backup_codes"].([]any)
	if len(codes) != 10 {
		t.Fatal("backup count")
	}
	next := func() string {
		f.advance(f.address)
		return f.post("auth/verify", f.challengeFor("login", f.address), 202)["proof"].(string)
	}
	a, b := next(), next()
	f.post("auth/continue", continuation{Proof: a, Factor: code}, 401)
	out := make(chan int, 2)
	for _, p := range []string{a, b} {
		go func() {
			out <- f.call("POST", "auth/continue", continuation{Proof: p, Factor: codes[0].(string)}, nil).Code
		}()
	}
	x, y := <-out, <-out
	if x+y != 601 {
		t.Fatal(x, y)
	}
}

func TestStaffAuthenticatorProof(t *testing.T) {
	f := newFixture(t)
	m := f.login()
	f.fresh()
	setup := f.post("me/factor", nil, 200)
	k, err := otp.NewKeyFromURL(setup["uri"].(string))
	if err != nil {
		t.Fatal(err)
	}
	code, err := totp.GenerateCode(k.Secret(), time.Now())
	if err != nil {
		t.Fatal(err)
	}
	codes := f.post("me/factor/confirm", confirmation{setup["proof"].(string), code}, 200)["backup_codes"].([]any)
	check := func(factor string, want bool) {
		f.advance(f.address)
		v := f.challengeFor("reauth", "")
		v.Factor = factor
		f.post("auth/verify", v, 204)
		var ok bool
		if err := f.pool.QueryRow(t.Context(), "SELECT coalesce(authenticator_until>now(),false) FROM identity.session WHERE id=$1", m["session_id"]).Scan(&ok); err != nil || ok != want {
			t.Fatal("staff proof", ok, err)
		}
	}
	check(codes[0].(string), false)
	// Advance the authenticator by one accepted clock-skew step.
	next, err := totp.GenerateCode(k.Secret(), time.Now().Add(30*time.Second))
	if err != nil {
		t.Fatal(err)
	}
	check(next, true)
}

func TestActivityAndIsolation(t *testing.T) {
	f := newFixture(t)
	d := f.login()
	original := f.cookies
	f.sql("INSERT INTO identity.activity(account_id,event,request_id,occurred_at) VALUES($1,'old_event','test',now()-interval '91 days')", d["account_id"])
	f.advance(f.address)
	v := f.challengeFor("login", f.address)
	v.Code = "invalid"
	for range 3 {
		f.post("auth/verify", v, 401)
	}
	w := f.call("GET", "me/security", nil, f.cookies)
	f.check(w, 200)
	if strings.Contains(w.Body.String(), "old_event") || !strings.Contains(w.Body.String(), "suspicious_login") {
		t.Fatal("history boundary or alert")
	}
	f.address = strings.ToLower(token()) + "@example.test"
	f.login()
	f.check(f.call("DELETE", "me/sessions/"+d["session_id"].(string), nil, f.cookies), 404)
	f.check(f.call("GET", "me/sessions", nil, original), 200)
}

type fakeGoogle struct{ profile claims }

func (g fakeGoogle) start(st oauthState) string {
	return "https://example.test/?state=" + url.QueryEscape(st.State)
}

func (g fakeGoogle) exchange(context.Context, string, oauthState) (claims, error) {
	return g.profile, nil
}

func TestGoogleBinding(t *testing.T) {
	f := newFixture(t)
	f.address = strings.ToLower(token()) + "@gmail.com"
	d := f.login()
	f.fresh()
	r := httpapi.New(slog.New(slog.DiscardHandler), nil)
	normal := f.handler
	f.google = fakeGoogle{claims{Subject: token(), Address: f.address, Verified: true}}
	r.Post("/v1/auth/google", f.googleStart)
	r.Get("/v1/auth/google/callback", f.googleCallback)
	f.handler = r
	flow := func(link bool, want int) object {
		w := f.call("POST", "auth/google", object{"link": link}, f.cookies)
		u, err := url.Parse(f.check(w, 200)["url"].(string))
		if err != nil {
			t.Fatal(err)
		}
		cs := append(w.Result().Cookies(), f.cookies...)
		return f.check(f.call("GET", "auth/google/callback?code=test&"+u.RawQuery, nil, cs), want)
	}
	flow(false, 409)
	flow(true, 204)
	ownerCookies := f.cookies
	f.cookies = nil
	if flow(false, 200)["account_id"] != d["account_id"] {
		t.Fatal("incorrect binding")
	}
	// Revoke provider access through the verified email session. Returning
	// through email must still resolve the original account after unlinking.
	f.handler = normal
	f.cookies = ownerCookies
	f.check(f.call("DELETE", "me/google", nil, f.cookies), 204)
	if f.login()["account_id"] != d["account_id"] {
		t.Fatal("unlink lost email access")
	}
}

func TestSecurityControls(t *testing.T) {
	f := newFixture(t)
	f.check(f.call("GET", "me/sessions", nil, nil), 401)
	req := httptest.NewRequest("POST", "/v1/auth/refresh", nil)
	w := httptest.NewRecorder()
	f.handler.ServeHTTP(w, req)
	f.check(w, 403)
	req.Header.Set("X-CC-Request", "1")
	req.Header.Set("Sec-Fetch-Site", "cross-site")
	w = httptest.NewRecorder()
	f.handler.ServeHTTP(w, req)
	f.check(w, 403)
	a := f.login()
	first := f.cookies
	f.login()
	f.check(f.call("DELETE", "me/sessions/"+a["session_id"].(string), nil, f.cookies), 204)
	f.check(f.call("GET", "me/sessions", nil, first), 401)
	f.sql("UPDATE identity.account SET staff=true WHERE id=$1", a["account_id"])
	f.check(f.call("GET", "me/sessions", nil, f.cookies), 401)
	f.advance(f.address)
	v := f.challengeFor("login", f.address)
	f.post("auth/verify", v, 403)
}

func TestContactUniquenessAndThrottle(t *testing.T) {
	f := newFixture(t)
	first := f.login()
	prev := f.address
	f.address = strings.ToLower(token()) + "@example.test"
	f.login()
	f.fresh()
	f.advance(prev)
	v := f.challengeFor("email", prev)
	f.post("auth/verify", v, 409)
	other := f.address
	f.address = prev
	if f.login()["account_id"] != first["account_id"] {
		t.Fatal("owner changed")
	}
	f.address = other
	f.advance(other)
	v = f.challengeFor("login", other)
	// Seed the independent login-attempt bucket without exhausting send quota.
	f.sql("INSERT INTO identity.attempt(bucket) SELECT $1::bytea FROM generate_series(1,15)", f.hash("limit", "login:"+other))
	f.post("auth/verify", v, 429)
}

func TestGatewayRetry(t *testing.T) {
	f := newFixture(t)
	// Keep tests independent from earlier mock messages by using a private
	// transaction-free, disposable database and draining the local fake queue.
	seen := make(chan string, 4)
	gateway := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var m message
		if r.Header.Get("Authorization") != "Bearer test" || json.NewDecoder(r.Body).Decode(&m) != nil {
			t.Error("invalid gateway envelope")
			w.WriteHeader(400)
			return
		}
		if m.Target == f.address {
			if len(m.Code) != 6 {
				t.Error("expected one-time code")
			}
			seen <- r.Header.Get("Idempotency-Key")
			if len(seen) == 1 {
				w.WriteHeader(503)
				return
			}
		}
		w.WriteHeader(202)
	}))
	defer gateway.Close()
	c := config.Identity{Key: f.key, Gateway: gateway.URL, GatewayToken: "test"}
	v := f.challengeFor("login", f.address)
	f.sql("UPDATE identity.delivery SET available_at=now()-interval '1 day' WHERE challenge_id=$1", v.ID)
	if err := Deliver(t.Context(), f.pool, c, modules.Set{}); err != nil || len(seen) != 0 {
		t.Fatal("disabled dispatch")
	}
	if err := Deliver(t.Context(), f.pool, c, f.enabled); err == nil || len(seen) != 1 {
		t.Fatal("failed delivery not retried", err)
	}
	f.sql("UPDATE identity.delivery SET available_at=now()-interval '1 day' WHERE challenge_id=$1", v.ID)
	if err := Deliver(t.Context(), f.pool, c, f.enabled); err != nil {
		t.Fatal(err)
	}
	if len(seen) != 2 {
		t.Fatal("missing retry")
	}
	if a, b := <-seen, <-seen; a == "" || a != b {
		t.Fatal("unstable delivery ID")
	}
	var count int
	if err := f.pool.QueryRow(t.Context(), "SELECT count(*) FROM identity.delivery WHERE challenge_id=$1", v.ID).Scan(&count); err != nil || count != 0 {
		t.Fatal("payload retained")
	}
}

func TestGoogleThirdPartyEmail(t *testing.T) {
	f := newFixture(t)
	r := httpapi.New(slog.New(slog.DiscardHandler), nil)
	f.google = fakeGoogle{claims{Subject: token(), Address: f.address, Verified: true}}
	r.Post("/v1/auth/google", f.googleStart)
	r.Get("/v1/auth/google/callback", f.googleCallback)
	f.handler = r
	start := f.call("POST", "auth/google", object{}, nil)
	u, err := url.Parse(f.check(start, 200)["url"].(string))
	if err != nil {
		t.Fatal(err)
	}
	cs := start.Result().Cookies()
	f.check(f.call("GET", "auth/google/callback?code=test&state=forged", nil, cs), 401)
	denied := f.check(f.call("GET", "auth/google/callback?code=test&"+u.RawQuery, nil, cs), 403)
	if denied["code"] != "email_verification_required" {
		t.Fatal("expected email-first fallback")
	}
	var exists bool
	if err := f.pool.QueryRow(t.Context(), "SELECT EXISTS(SELECT FROM identity.account WHERE email=$1)", f.address).Scan(&exists); err != nil || exists {
		t.Fatal("untrusted email created account")
	}
}

func TestGoogleNewRegistration(t *testing.T) {
	f := newFixture(t)
	r := httpapi.New(slog.New(slog.DiscardHandler), nil)
	addr := strings.ToLower(token()) + "@gmail.com"
	sub := token()
	f.google = fakeGoogle{claims{Subject: sub, Address: addr, Verified: true}}
	r.Post("/v1/auth/google", f.googleStart)
	r.Get("/v1/auth/google/callback", f.googleCallback)
	f.handler = r
	flow := func(want int) object {
		start := f.call("POST", "auth/google", object{}, nil)
		u, err := url.Parse(f.check(start, 200)["url"].(string))
		if err != nil {
			t.Fatal(err)
		}
		return f.check(f.call("GET", "auth/google/callback?code=test&"+u.RawQuery, nil, start.Result().Cookies()), want)
	}
	f.enabled[modules.Signup] = false
	flow(403)
	f.enabled[modules.Signup] = true
	account := flow(200)["account_id"]
	if account == nil || flow(200)["account_id"] != account {
		t.Fatal("returning user changed identity")
	}
	f.google = fakeGoogle{claims{Subject: token(), Address: addr, Verified: true}}
	flow(409)
}

func TestResendMessage(t *testing.T) {
	raw, err := emailBody(config.Identity{EmailFrom: "security@example.test"}, "", []byte(`{"target":"test@example.test","event":"login","code":"081234"}`))
	var out struct {
		Subject, Text string
		To            []string
	}
	if err != nil || json.Unmarshal(raw, &out) != nil || len(out.To) != 1 || out.To[0] != "test@example.test" || strings.Contains(out.Subject, "081234") || !strings.Contains(out.Text, "081234") {
		t.Fatal("invalid code email")
	}
	if _, err = emailBody(config.Identity{EmailFrom: "security@example.test"}, "", []byte(`{"target":"+23412345678"}`)); err == nil {
		t.Fatal("accepted phone")
	}
}

func TestBrevoRetry(t *testing.T) {
	f := newFixture(t)
	seen := make(chan string, 3)
	gateway := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var out struct {
			To          []struct{ Email string }
			Headers     map[string]string
			TextContent string
		}
		if r.Header.Get("api-key") != "test" || r.Header.Get("Authorization") != "" || json.NewDecoder(r.Body).Decode(&out) != nil || len(out.To) != 1 {
			t.Error("invalid Brevo request")
			w.WriteHeader(400)
			return
		}
		if out.To[0].Email == f.address {
			seen <- out.Headers["idempotencyKey"]
			if len(seen) == 1 {
				w.WriteHeader(503)
				return
			}
			w.WriteHeader(400)
			_, _ = w.Write([]byte(`{"code":"duplicate_parameter","message":"Duplicate idempotencyKey"}`))
			return
		}
		w.WriteHeader(201)
	}))
	defer gateway.Close()
	cfg := config.Identity{Key: f.key, Brevo: true, EmailFrom: "security@example.test", Gateway: gateway.URL, GatewayToken: "test"}
	v := f.challengeFor("login", f.address)
	deliver := func() error {
		f.sql("UPDATE identity.delivery SET available_at=now()-interval '1 day' WHERE challenge_id=$1", v.ID)
		return Deliver(t.Context(), f.pool, cfg, f.enabled)
	}
	if deliver() == nil || len(seen) != 1 {
		t.Fatal("temporary failure lost")
	}
	if err := deliver(); err != nil || len(seen) != 2 {
		t.Fatal("duplicate not acknowledged", err)
	}
	if first, second := <-seen, <-seen; first != second || !uuidPattern.MatchString(first) {
		t.Fatal("unstable Brevo key")
	}
	var remaining bool
	if err := f.pool.QueryRow(t.Context(), "SELECT EXISTS(SELECT FROM identity.delivery WHERE challenge_id=$1)", v.ID).Scan(&remaining); err != nil || remaining {
		t.Fatal("retry still queued")
	}
}
