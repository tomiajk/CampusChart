// Package staff composes M01 authentication with live, environment-bound
// authorization. Domain services still own their business invariants.
package staff

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"errors"
	"net/http"
	"regexp"
	"strings"

	"campuscharts/api/internal/httpapi"
	"campuscharts/api/internal/identity"
	"campuscharts/api/internal/modules"
	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
)

const cookieName = "__Host-cc-staff"

type service struct {
	flags modules.Set
	env   string
}
type object map[string]any
type operation struct {
	context.Context
	pgx.Tx
	identity.Owner
	service
}

func (o operation) row(q string, args ...any) pgx.Row { return o.QueryRow(o.Context, q, args...) }
func (o operation) exec(q string, args ...any) error {
	_, err := o.Exec(o.Context, q, args...)
	return err
}

var decimalID = regexp.MustCompile("^[0-9]{1,19}$")
var reference = regexp.MustCompile(`^[A-Za-z][A-Za-z0-9_-]{2,79}$`)
var uuid = regexp.MustCompile(`^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$`)

// Register returns the guard used by every domain mounted by internal/app.
// Ordinary requests never inherit the legacy account's staff bit.
func Register(r chi.Router, base identity.Guard, flags modules.Set, env string) identity.Guard {
	s := service{flags, env}
	// Resolve one account role under the same identity lock used by conversions.
	// Staff permissions remain independent and always require authorization.
	r.Get("/v1/me/role", func(w http.ResponseWriter, r *http.Request) {
		base(w, r, func(ctx context.Context, tx pgx.Tx, u identity.Owner) (int, any, error) {
			if u.Staff {
				return 200, object{"role": "admin"}, nil
			}
			var active bool
			if flags[modules.Artist] {
				if err := tx.QueryRow(ctx, "SELECT EXISTS(SELECT FROM profiles.artist WHERE account_id=$1 AND inactive_since IS NULL)", u.ID).Scan(&active); err != nil {
					return 0, nil, err
				}
			}
			if active {
				return 200, object{"role": "artist"}, nil
			}
			return 200, object{"role": "fan"}, nil
		})
	})
	guard := func(w http.ResponseWriter, r *http.Request, action identity.Owned) {
		base(w, r, func(ctx context.Context, tx pgx.Tx, u identity.Owner) (int, any, error) {
			pattern := chi.RouteContext(ctx).RoutePattern()
			privileged := strings.HasPrefix(pattern, "/v1/staff/") || strings.HasPrefix(pattern, "/v1/admin/")
			if !privileged {
				// Staff accounts retain identity and security controls but cannot
				// exercise personal profile, listener or studio authority.
				if u.Staff && strings.HasPrefix(pattern, "/v1/me/") && pattern != "/v1/me/restore" {
					return 403, nil, nil
				}
				u.Staff = false
				return action(ctx, tx, u)
			}
			o := operation{ctx, tx, u, s}
			return o.authorize(r, pattern, action)
		})
	}
	if flags[modules.StaffAccess] {
		// Preparation is a private M01 read. It never grants a role or session.
		r.Get("/v1/me/staff-preparation", func(w http.ResponseWriter, r *http.Request) {
			base(w, r, func(ctx context.Context, tx pgx.Tx, u identity.Owner) (int, any, error) {
				var seconds int
				var dashboard bool
				err := tx.QueryRow(ctx, `SELECT CASE WHEN a.email_verified_at IS NOT NULL AND a.factor IS NOT NULL THEN
 greatest(0,floor(extract(epoch FROM s.authenticator_until-now()))::int) ELSE 0 END,
 EXISTS(SELECT FROM staff.live WHERE account=a.id AND environment=$3 AND scope='*' AND role=ANY($4))
 FROM identity.session s JOIN identity.account a ON a.id=s.account_id WHERE s.id=$1 AND a.id=$2`, u.SessionID, u.ID, env, roles("/v1/staff/dashboard")).Scan(&seconds, &dashboard)
				if err != nil {
					return 0, nil, err
				}
				return 200, object{"account_id": u.ID, "proof_seconds": seconds, "dashboard_access": flags[modules.StaffDashboard] && dashboard, "founder_direct": env == "staging" && u.Founder}, nil
			})
		})
		s.routes(r, guard)
	}
	return guard
}

// Use the matched route, never a user-controlled prefix or role header.
func roles(pattern string) []string {
	parts := strings.Split(pattern, "/")
	if len(parts) < 4 {
		return nil
	}
	switch parts[3] {
	case "institutions":
		return []string{"institutions"}
	case "media", "artists":
		return []string{"moderator"}
	case "links":
		return []string{"integrations"}
	case "submissions":
		return []string{"music"}
	case "cases":
		return []string{"moderator", "rights", "appeals", "integrity"}
	case "ranking-runs", "ranking-decisions":
		return []string{"integrity"}
	case "chart-activations", "editions":
		return []string{"publisher"}
	case "awards":
		return []string{"awards"}
	case "discovery-picks":
		return []string{"editor"}
	case "roles", "grants", "approvals":
		return []string{"access_admin", "owner"}
	case "audit":
		return []string{"auditor"}
	case "operations", "incidents":
		return []string{"operator"}
	case "dashboard":
		return []string{"analyst", "owner"}
	case "support":
		return []string{"support"}
	}
	return nil
}

func digest(value string) []byte { sum := sha256.Sum256([]byte(value)); return sum[:] }

func (o operation) authorize(r *http.Request, path string, fn identity.Owned) (int, any, error) {
	target := chi.URLParam(r, "id")
	if !uuid.MatchString(target) && !decimalID.MatchString(target) {
		target = ""
	}
	op := r.Method + " " + path
	reason := r.Header.Get("X-CC-Reason")
	if !reference.MatchString(reason) {
		reason = ""
	}
	role := "none"
	approval := ""
	summary := "read"
	if r.Method != "GET" {
		summary = "mutation"
	}
	// A nested pgx transaction is a savepoint. Roll back a rejected domain
	// command before committing its redacted denial in the outer transaction.
	finish := func(code int, body any) (int, any, error) {
		if code >= 400 {
			summary = "rejected"
		}
		if err := o.exec(`INSERT INTO staff.audit(environment,actor,role,operation,target,reason,request_id,outcome,high_impact,approval,summary)
 VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,nullif($10,'')::uuid,$11)`, o.env, o.ID, role, op, target, reason, httpapi.RequestID(o.Context), code, r.Method != "GET" || strings.Contains(path, "/cases"), approval, summary); err != nil {
			return 0, nil, err
		}
		if code >= 400 {
			return 200, http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { httpapi.Error(w, r, code) }), nil
		}
		return code, body, nil
	}
	if !o.flags[modules.StaffAccess] {
		return finish(403, nil)
	}
	login := path == "/v1/staff/session" && r.Method == "POST"
	accept := path == "/v1/staff/invitations/{id}/accept"
	logout := path == "/v1/staff/session" && r.Method == "DELETE"
	if !logout && r.Method != "GET" && !login && reason == "" {
		return finish(403, nil)
	}
	var strong bool
	if err := o.row(`SELECT coalesce(s.authenticator_until>now(),false) AND a.factor IS NOT NULL AND
 EXISTS(SELECT FROM staff.deployment WHERE environment=$3) AND
 NOT EXISTS(SELECT FROM profiles.owner WHERE account_id=a.id AND suspended)
 FROM identity.session s JOIN identity.account a ON a.id=s.account_id WHERE s.id=$1 AND a.id=$2`, o.SessionID, o.ID, o.env).Scan(&strong); err != nil {
		return 0, nil, err
	}
	// Keep invitation acceptance and protected dual-review actions independent.
	if o.env == "staging" && o.Founder && !accept {
		strong = true
	}
	if (r.Method != "GET" && !logout || strings.Contains(path, "/support/")) && !strong {
		return finish(403, nil)
	}
	if accept {
		role = "invitee"
	} else {
		if !o.Staff {
			return finish(403, nil)
		}
		allowed := roles(path)
		if login || logout {
			allowed = nil
		}
		if !login && !logout && len(allowed) == 0 {
			return finish(403, nil)
		}
		if !login {
			c, err := r.Cookie(cookieName)
			if err != nil {
				return finish(403, nil)
			}
			tag, err := o.Exec(o.Context, `UPDATE staff.session s SET touched=now() FROM staff.principal p
 WHERE s.account=p.account AND p.account=$1 AND s.parent=$2 AND s.digest=$3 AND p.version=s.version
 AND s.touched>now()-interval '15 minutes' AND s.started>now()-interval '8 hours'`, o.ID, o.SessionID, digest(c.Value))
			if err != nil {
				return 0, nil, err
			}
			if tag.RowsAffected() != 1 {
				return finish(403, nil)
			}
		}
		// Recheck grants on each request. A scoped grant cannot authorize a
		// collection endpoint whose query could expose other resources.
		err := o.row(`SELECT role FROM staff.live WHERE account=$1 AND environment=$2
 AND ($3::text[] IS NULL OR (role=ANY($3) AND (scope='*' OR scope=$4)))
 ORDER BY role LIMIT 1`, o.ID, o.env, allowed, target).Scan(&role)
		if errors.Is(err, pgx.ErrNoRows) {
			return finish(403, nil)
		}
		if err != nil {
			return 0, nil, err
		}
		if strings.HasPrefix(path, "/v1/staff/cases/") && target != "" {
			// A multi-role staff member must use the specific queue's permission.
			// The M14 view repeats this check when it evaluates conflicts.
			var required string
			err = o.row(`SELECT CASE WHEN appeal_track THEN 'appeals' WHEN queue='rights' THEN 'rights'
 WHEN queue='integrity' THEN 'integrity' ELSE 'moderator' END FROM moderation.ticket WHERE id::text=$1`, target).Scan(&required)
			if errors.Is(err, pgx.ErrNoRows) {
				return finish(404, nil)
			}
			if err != nil {
				return 0, nil, err
			}
			if err = o.row("SELECT role FROM staff.live WHERE account=$1 AND role=$2 AND (scope='*' OR scope=$3) LIMIT 1", o.ID, required, target).Scan(&role); errors.Is(err, pgx.ErrNoRows) {
				return finish(403, nil)
			}
			if err != nil {
				return 0, nil, err
			}
		}
		if err = o.exec("UPDATE staff.principal SET last_active=now() WHERE account=$1", o.ID); err != nil {
			return 0, nil, err
		}
		if strings.HasPrefix(path, "/v1/staff/cases") {
			if err = o.exec("SELECT set_config('staff.reviewer',$1,true)", o.ID); err != nil {
				return 0, nil, err
			}
		}
	}
	if !o.flags[modules.StaffApprovals] && (path == "/v1/staff/editions/{id}/publish" || path == "/v1/staff/discovery-picks/{id}/approve" || path == "/v1/staff/chart-activations") {
		return finish(403, nil)
	}
	if ok, err := o.current(path, target); err != nil || !ok {
		if err != nil {
			return 0, nil, err
		}
		return finish(409, nil)
	}
	inner, err := o.Begin(o.Context)
	if err != nil {
		return 0, nil, err
	}
	u := o.Owner
	u.Staff = !accept
	u.Fresh = strong
	u.Confirm = func(revision, payload string) (bool, error) {
		if !o.flags[modules.StaffApprovals] {
			return false, nil
		}
		approval = r.Header.Get("X-CC-Approval")
		if approval != "" && !uuid.MatchString(approval) {
			approval = ""
			return false, nil
		}
		scoped := o
		scoped.Tx = inner
		return scoped.confirm(&approval, op, target, role, reason, revision, payload)
	}
	code, body, err := fn(o.Context, inner, u)
	if code == 202 && body == nil && (path == "/v1/admin/artists/{id}" || path == "/v1/staff/awards/{id}/revoke") {
		if approval == "" {
			code = 403
		} else if r.Header.Get("X-CC-Approval") != "" {
			code = 409
		} else {
			summary = "proposed"
			body = object{"approval_id": approval}
		}
	}
	if err != nil || code >= 400 {
		summary = "rejected"
		if e := inner.Rollback(o.Context); e != nil {
			return 0, nil, e
		}
		if err != nil {
			code = 503
			var pe *pgconn.PgError
			if errors.Is(err, pgx.ErrNoRows) {
				code = 404
			} else if errors.As(err, &pe) && (pe.Code == "23505" || pe.Code == "23P01") {
				code = 409
			}
		}
		return finish(code, nil)
	}
	if err = inner.Commit(o.Context); err != nil {
		return 0, nil, err
	}
	if v, ok := body.(object); ok {
		if state, ok := v["state"].(string); ok {
			summary = state
		}
		if strings.Contains(path, "/approvals/") || accept {
			approval = target
		}
		if id, ok := v["id"].(string); ok && uuid.MatchString(id) {
			target = id
		}
	}
	return finish(code, body)
}

// Set-Cookie runs only after the outer transaction (including audit) commits.
func (o operation) session(login bool) (int, any, error) {
	token := ""
	age := -1
	if login {
		b := make([]byte, 32)
		rand.Read(b)
		token = base64.RawURLEncoding.EncodeToString(b)
		age = 28800
		if err := o.exec(`INSERT INTO staff.session(account,parent,digest,version)
 SELECT account,$2,$3,version FROM staff.principal WHERE account=$1
 ON CONFLICT(account) DO UPDATE SET parent=excluded.parent,digest=excluded.digest,version=excluded.version,started=now(),touched=now()`, o.ID, o.SessionID, digest(token)); err != nil {
			return 0, nil, err
		}
	} else if err := o.exec("DELETE FROM staff.session WHERE account=$1", o.ID); err != nil {
		return 0, nil, err
	}
	return 204, http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		http.SetCookie(w, &http.Cookie{Name: cookieName, Value: token, MaxAge: age, Secure: true, HttpOnly: true, SameSite: http.SameSiteStrictMode, Path: "/"})
		w.WriteHeader(204)
	}), nil
}
