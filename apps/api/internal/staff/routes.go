package staff

import (
	"context"
	"encoding/json"
	"net/http"
	"sort"
	"strconv"

	"campuscharts/api/internal/httpapi"
	"campuscharts/api/internal/identity"
	"campuscharts/api/internal/modules"
	"campuscharts/api/internal/notifications"
	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

func names(flags modules.Set) []string {
	var out []string
	for name, on := range flags {
		if on {
			out = append(out, name)
		}
	}
	sort.Strings(out)
	return out
}

// Observe records changes seen by an API process after bootstrap. The
// deployment remains the sole source of configuration.
func Observe(ctx context.Context, db *pgxpool.Pool, env string, flags modules.Set) error {
	_, err := db.Exec(ctx, `INSERT INTO staff.configuration(environment,enabled)
 SELECT environment,$2 FROM staff.deployment WHERE environment=$1 AND
 (SELECT enabled FROM staff.configuration WHERE environment=$1 ORDER BY id DESC LIMIT 1) IS DISTINCT FROM $2::text[]`, env, names(flags))
	return err
}

type incident struct {
	State    string `json:"state"`
	Version  int    `json:"version"`
	Severity int    `json:"severity"`
	ref      string
}

func (s service) routes(r chi.Router, guard identity.Guard) {
	for _, v := range []struct{ method, path, flag, action string }{
		{"POST", "session", modules.StaffAccess, "login"},
		{"DELETE", "session", modules.StaffAccess, "logout"},
		{"GET", "roles", modules.StaffRoles, "roles"},
		{"GET", "grants", modules.StaffRoles, "grants"},
		{"POST", "grants", modules.StaffRoles, "propose"},
		{"DELETE", "grants/{id}", modules.StaffRoles, "revoke"},
		{"GET", "approvals", modules.StaffApprovals, "approvals"},
		{"POST", "approvals/{id}", modules.StaffApprovals, "approve"},
		{"POST", "invitations/{id}/accept", modules.StaffRoles, "accept"},
		{"GET", "audit", modules.StaffAudit, "audit"},
		{"GET", "dashboard", modules.StaffDashboard, "dashboard"},
		{"GET", "operations", modules.StaffOps, "operations"},
		{"POST", "operations/mail/{id}/retry", modules.StaffOps, "retry"},
		{"GET", "operations/alerts", modules.StaffOps, "alerts"},
		{"POST", "operations/alerts/{id}/review", modules.StaffOps, "review"},
		{"GET", "incidents", modules.StaffOps, "incidents"},
		{"POST", "incidents", modules.StaffOps, "incident"},
		{"PATCH", "incidents/{id}", modules.StaffOps, "incident"},
		{"GET", "support/{id}", modules.StaffAccess, "support"},
	} {
		if !s.flags[v.flag] {
			continue
		}
		if (v.action == "propose" || v.action == "accept" || v.action == "approve") && (!s.flags[modules.StaffRoles] || !s.flags[modules.StaffApprovals]) {
			continue
		}
		r.MethodFunc(v.method, "/v1/staff/"+v.path, func(w http.ResponseWriter, r *http.Request) {
			var retry struct {
				Attempt int `json:"attempt"`
			}
			if v.action == "retry" && !httpapi.ReadJSON(w, r, &retry, 512) {
				return
			}
			var g grant
			var change incident
			if v.action == "propose" && !httpapi.ReadJSON(w, r, &g, 1024) {
				return
			}
			if v.action == "incident" && !httpapi.ReadJSON(w, r, &change, 1024) {
				return
			}
			guard(w, r, func(ctx context.Context, tx pgx.Tx, u identity.Owner) (int, any, error) {
				o := operation{ctx, tx, u, s}
				id := chi.URLParam(r, "id")
				ref := r.Header.Get("X-CC-Reason")
				switch v.action {
				case "login", "logout":
					return o.session(v.action == "login")
				case "propose":
					return o.propose(g, ref)
				case "approve", "accept":
					return o.approve(id, v.action == "accept")
				case "revoke":
					return o.revoke(id)
				case "incident":
					change.ref = ref
					return o.incident(id, change)
				case "retry":
					notice, err := strconv.ParseInt(id, 10, 64)
					if err != nil || notice < 1 || retry.Attempt < 1 || retry.Attempt > 5 {
						return 422, nil, nil
					}
					ok, err := notifications.RecoverLease(ctx, tx, notice, retry.Attempt)
					if err != nil || !ok {
						return 409, nil, err
					}
					var run string
					err = o.row("INSERT INTO staff.operation_run(actor,notice,attempt) VALUES($1,$2,$3) RETURNING id::text", u.ID, notice, retry.Attempt).Scan(&run)
					return 202, object{"id": run, "state": "queued"}, err
				case "review":
					tag, err := o.Exec(ctx, "UPDATE staff.alert SET reviewed_by=$2 WHERE id::text=$1 AND reviewed_by IS NULL AND account<>$2", id, u.ID)
					if err != nil || tag.RowsAffected() != 1 {
						return 409, nil, err
					}
					return 204, nil, nil
				case "support":
					if !reference.MatchString(ref) {
						return 403, nil, nil
					}
				}
				return o.read(v.action, id, r.URL.Query().Get("before"))
			})
		})
	}
}

// Only fixed queries are selectable. Return aggregate operational counts
// without exposing message content, connection tokens or raw contact data.
func (o operation) read(action, id, cursor string) (int, any, error) {
	var data json.RawMessage
	var err error
	switch action {
	case "roles":
		err = o.row("SELECT jsonb_build_object('roles',jsonb_agg(name ORDER BY name)) FROM staff.role").Scan(&data)
	case "support":
		err = o.row(`SELECT jsonb_build_object('id',id,'email',left(email,1)||'***@***','created_at',created_at)
 FROM identity.account WHERE id::text=$1`, id).Scan(&data)
	case "dashboard":
		err = o.row(`SELECT jsonb_build_object('as_of',now(),'accounts',(SELECT count(*) FROM identity.account),
 'artists',(SELECT count(*) FROM music.artist),'songs',(SELECT count(*) FROM music.catalogue),
 'recordings',(SELECT count(*) FROM music.song),
 'chart_activations',(SELECT count(*) FROM charts.activation WHERE effective_from<=now()),
 'chart_editions',(SELECT count(*) FROM charts.edition),
 'institutions',(SELECT count(*) FROM membership.institution WHERE retired_at IS NULL),
 'open_cases',(SELECT count(*) FROM moderation.ticket WHERE finalized IS NULL),
 'overdue',(SELECT count(*) FROM moderation.ticket WHERE finalized IS NULL AND due<now()),
 'pending_approvals',(SELECT count(*) FROM staff.proposal WHERE approver IS NULL AND created_at>now()-interval '24 hours'))`).Scan(&data)
	case "operations":
		enabled := names(o.flags)
		err = o.row(`SELECT jsonb_build_object('as_of',now(),'environment',$1::text,'enabled',$2::text[],
 'configuration_history',(SELECT coalesce(jsonb_agg(x),'[]') FROM (SELECT enabled,observed_at FROM staff.configuration WHERE environment=$1 ORDER BY id DESC LIMIT 10)x),
 'heartbeat',(SELECT to_jsonb(h) FROM staff.heartbeat h WHERE environment=$1),
 'expired_leases',(SELECT coalesce(jsonb_agg(x),'[]') FROM (SELECT notice,attempts FROM notifications.mail WHERE state='leased' AND available_at<=now() AND attempts BETWEEN 1 AND 5 ORDER BY available_at LIMIT 50)x),
 'failed_mail',(SELECT count(*) FROM notifications.mail WHERE state='failed'),
 'queued_mail',(SELECT count(*) FROM notifications.mail WHERE state='queued'),
 'oldest_delivery',(SELECT min(created_at) FROM identity.delivery),
 'incidents',(SELECT count(*) FROM staff.incident WHERE state<>'closed'),
 'security_alerts',(SELECT count(*) FROM staff.alert WHERE reviewed_by IS NULL),
 'providers',(SELECT coalesce(jsonb_object_agg(status,n),'{}') FROM (SELECT status,count(*) n FROM integrations.sync GROUP BY status)x))`, o.env, enabled).Scan(&data)
	case "audit", "alerts":
		var before int64
		if cursor != "" {
			before, err = strconv.ParseInt(cursor, 10, 64)
			if err != nil || before <= 0 {
				return 422, nil, nil
			}
		}
		if action == "alerts" {
			err = o.row(`SELECT jsonb_build_object('items',coalesce(jsonb_agg(x),'[]')) FROM
 (SELECT id,kind,created_at FROM staff.alert WHERE reviewed_by IS NULL AND ($1::bigint=0 OR id<$1) ORDER BY id DESC LIMIT 50)x`, before).Scan(&data)
			break
		}
		err = o.row(`SELECT jsonb_build_object('items',coalesce(jsonb_agg(x),'[]')) FROM
 (SELECT * FROM staff.audit WHERE environment=$1 AND ($2::bigint=0 OR id<$2) ORDER BY id DESC LIMIT 50)x`, o.env, before).Scan(&data)
	default:
		if cursor != "" && !uuid.MatchString(cursor) {
			return 422, nil, nil
		}
		var q string
		switch action {
		case "grants":
			q = `SELECT e.id,e.account,e.role,e.scope,e.expires_at,e.revoked_at,p.version,p.active,p.last_active,e.granted_at+interval '3 months' review_due
 FROM staff.entitlement e JOIN staff.principal p USING(account) WHERE ($1='' OR e.id::text<$1) ORDER BY e.id DESC LIMIT 50`
		case "approvals":
			q = `SELECT id,target,role,scope,minutes,reference,version,proposer,approver,created_at+interval '24 hours' expires_at
 FROM staff.proposal WHERE accepted_at IS NULL AND created_at>now()-interval '24 hours' AND ($1='' OR id::text<$1) ORDER BY id DESC LIMIT 50`
		case "incidents":
			q = `SELECT i.*,(SELECT jsonb_agg(t ORDER BY version) FROM staff.timeline t WHERE t.incident=i.id) timeline
 FROM staff.incident i WHERE ($1='' OR id::text<$1) ORDER BY id DESC LIMIT 50`
		default:
			return 404, nil, nil
		}
		err = o.row("SELECT jsonb_build_object('items',coalesce(jsonb_agg(x),'[]')) FROM ("+q+")x", cursor).Scan(&data)
	}
	return 200, data, err
}
