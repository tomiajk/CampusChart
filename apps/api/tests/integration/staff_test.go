package integration

import (
	"bytes"
	"campuscharts/api/internal/config"
	"campuscharts/api/internal/httpapi"
	"campuscharts/api/internal/identity"
	"campuscharts/api/internal/modules"
	"campuscharts/api/internal/profiles"
	"campuscharts/api/internal/staff"
	"encoding/json"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestStaffGovernance(t *testing.T) {
	f := chartFixture(t)
	owner, admin, user := f.user(false), f.user(false), f.user(false)
	ctx := t.Context()
	bootstrap := func() error { return staff.Bootstrap(ctx, f.p, "staging", owner.account, admin.account) }
	if bootstrap() == nil {
		t.Fatal("bootstrap without authenticator")
	}
	// Simulate M01's stronger proof independently of the ordinary fresh flag.
	proof := func(m member) {
		f.sql("UPDATE identity.session SET authenticator_until=now()+interval '5 minutes' WHERE account_id=$1", m.account)
	}
	proof(owner)
	proof(admin)
	if err := bootstrap(); err != nil {
		t.Fatal(err)
	}
	if bootstrap() == nil {
		t.Fatal("second bootstrap")
	}
	victim := f.user(false)
	artistID := f.create(victim, "Artist "+random()[:7], f.school(f.user(true)))["artist_id"].(string)
	flags := modules.Set{modules.Artist: true, modules.StaffAccess: true, modules.StaffRoles: true, modules.StaffAudit: true, modules.StaffOps: true, modules.StaffDashboard: true, modules.StaffApprovals: true}
	mount := func(env string) {
		r := httpapi.New(slog.New(slog.DiscardHandler), flags.Public())
		g := staff.Register(r, identity.Protect(f.p, config.Identity{Key: f.key}), flags, env)
		profiles.Register(r, f.p, g, flags, f.store)
		f.h = r
	}
	mount("staging")
	if err := staff.Observe(ctx, f.p, "staging", flags); err != nil {
		t.Fatal(err)
	}
	cookies := map[string]*http.Cookie{}
	call := func(m member, method, path string, body any, want int) jsonMap {
		t.Helper()
		b, _ := json.Marshal(body)
		req := httptest.NewRequest(method, "/v1/staff/"+path, bytes.NewReader(b))
		req.Header.Set("Content-Type", "application/json")
		req.Header.Set("X-CC-Request", "1")
		req.Header.Set("X-CC-Reason", "CASE-12")
		req.AddCookie(&http.Cookie{Name: "__Host-cc-access", Value: m.access})
		if c := cookies[m.account]; c != nil {
			req.AddCookie(c)
		}
		w := httptest.NewRecorder()
		f.h.ServeHTTP(w, req)
		if w.Code != want {
			t.Fatalf("%s %s got %d want %d %s", method, path, w.Code, want, w.Body.String())
		}
		for _, c := range w.Result().Cookies() {
			if !c.Secure || !c.HttpOnly || c.SameSite != http.SameSiteStrictMode {
				t.Fatal("unsafe cookie")
			}
			cookies[m.account] = c
		}
		var out jsonMap
		if want == 200 || want == 201 || want == 202 {
			if err := json.Unmarshal(w.Body.Bytes(), &out); err != nil {
				t.Fatal(err)
			}
		}
		return out
	}
	call(owner, "GET", "roles", nil, 403)
	call(owner, "POST", "session", nil, 403)
	proof(owner)
	proof(admin)
	call(owner, "POST", "session", nil, 204)
	call(admin, "POST", "session", nil, 204)
	call(owner, "GET", "roles", nil, 200)
	original := cookies[owner.account]
	call(owner, "POST", "session", nil, 204)
	replacement := cookies[owner.account]
	cookies[owner.account] = original
	call(owner, "GET", "roles", nil, 403)
	cookies[owner.account] = replacement
	flags[modules.StaffAccess] = false
	mount("staging")
	call(owner, "GET", "roles", nil, 404)
	flags[modules.StaffAccess] = true
	mount("staging")
	call(owner, "GET", "dashboard", nil, 200)
	call(owner, "GET", "audit", nil, 403)
	mount("production")
	call(owner, "GET", "roles", nil, 403)
	mount("staging")
	var ownerGrant string
	if err := f.p.QueryRow(ctx, "SELECT id::text FROM staff.entitlement WHERE role='owner'").Scan(&ownerGrant); err != nil {
		t.Fatal(err)
	}
	call(admin, "DELETE", "grants/"+ownerGrant, nil, 409)
	grant := jsonMap{"account_id": owner.account, "role": "operator", "scope": "*", "version": 0}
	call(owner, "POST", "grants", grant, 403)
	grant["account_id"] = user.account
	pending := call(owner, "POST", "grants", grant, 201)["id"].(string)
	call(admin, "GET", "approvals", nil, 200)
	call(owner, "POST", "approvals/"+pending, nil, 403)
	call(admin, "POST", "approvals/"+pending, nil, 200)
	proof(user)
	accept := "invitations/" + pending + "/accept"
	id := call(user, "POST", accept, nil, 201)["id"].(string)
	proof(user)
	call(user, "POST", accept, nil, 409)
	call(user, "POST", "session", nil, 204)
	call(user, "GET", "operations", nil, 200)
	call(user, "GET", "operations/alerts", nil, 200)
	var notice string
	if err := f.p.QueryRow(ctx, `INSERT INTO notifications.notice(account,role,topic,source,template,priority,target_type,occurred_at,group_key)
 VALUES($1,'account','account','staff-fixture','welcome',2,'profile',now(),'fixture') RETURNING id::text`, user.account).Scan(&notice); err != nil {
		t.Fatal(err)
	}
	f.sql("INSERT INTO notifications.mail(notice,attempts,state,available_at) VALUES($1::text::bigint,1,'leased',now()+interval '1 hour')", notice)
	f.sql("INSERT INTO notifications.attempt(notice,number) VALUES($1::text::bigint,1)", notice)
	retry := "operations/mail/" + notice + "/retry"
	call(user, "POST", retry, jsonMap{"attempt": 1}, 409)
	f.sql("UPDATE notifications.mail SET available_at=now()-interval '1 minute' WHERE notice::text=$1", notice)
	call(user, "POST", retry, jsonMap{"attempt": 1}, 202)
	call(user, "POST", retry, jsonMap{"attempt": 1}, 409)
	f.number(1, "SELECT count(*) FROM staff.operation_run WHERE notice::text=$1", notice)
	call(user, "GET", "roles", nil, 403)
	incident := call(user, "POST", "incidents", jsonMap{"state": "open", "severity": 1}, 200)["id"].(string)
	call(user, "PATCH", "incidents/"+incident, jsonMap{"state": "contained", "version": 1}, 200)
	call(user, "GET", "incidents", nil, 200)
	f.sql("UPDATE staff.session SET touched=now()-interval '16 minutes' WHERE account=$1", user.account)
	call(user, "GET", "operations", nil, 403)
	call(user, "POST", "session", nil, 204)
	call(owner, "GET", "grants", nil, 200)
	call(admin, "DELETE", "grants/"+id, nil, 204)
	call(user, "GET", "operations", nil, 403)
	f.number(0, "SELECT count(*) FROM staff.session WHERE account=$1", user.account)
	// Change the target version between proposal and approval.
	grant["version"] = 3
	stale := call(owner, "POST", "grants", grant, 201)["id"].(string)
	f.sql("UPDATE staff.principal SET version=version+1 WHERE account=$1", user.account)
	call(admin, "POST", "approvals/"+stale, nil, 409)
	// Exercise the real M02 command through the composed M15 guard.
	for _, m := range []member{owner, admin} {
		f.sql("INSERT INTO staff.entitlement(account,role,scope) VALUES($1,'moderator','*')", m.account)
		call(m, "POST", "session", nil, 204)
	}
	suspend := func(m member, approval string, want int) string {
		req := httptest.NewRequest("PATCH", "/v1/admin/artists/"+artistID, bytes.NewBufferString(`{"action":"suspend","version":1}`))
		req.Header.Set("Content-Type", "application/json")
		req.Header.Set("X-CC-Request", "1")
		req.Header.Set("X-CC-Reason", "CASE-123")
		req.Header.Set("X-CC-Approval", approval)
		req.AddCookie(&http.Cookie{Name: "__Host-cc-access", Value: m.access})
		req.AddCookie(cookies[m.account])
		w := httptest.NewRecorder()
		f.h.ServeHTTP(w, req)
		if w.Code != want {
			t.Fatal("suspend", w.Code, w.Body.String())
		}
		if want == 202 {
			var out jsonMap
			if err := json.Unmarshal(w.Body.Bytes(), &out); err != nil {
				t.Fatal(err)
			}
			return out["approval_id"].(string)
		}
		return ""
	}
	approval := suspend(owner, "", 202)
	suspend(owner, approval, 409)
	f.number(0, "SELECT count(*) FROM profiles.owner WHERE account_id=$1 AND suspended", victim.account)
	suspend(admin, approval, 204)
	f.number(1, "SELECT count(*) FROM profiles.owner WHERE account_id=$1 AND suspended", victim.account)
	// Simulate audit storage failure inside this isolated test database.
	f.sql("ALTER TABLE staff.audit ADD CONSTRAINT outage CHECK(false) NOT VALID")
	grant["version"] = 4
	call(owner, "POST", "grants", grant, 503)
	f.number(2, "SELECT count(*) FROM staff.proposal")
	if _, err := f.p.Exec(ctx, "DELETE FROM staff.audit"); err == nil {
		t.Fatal("mutable audit")
	}
}
