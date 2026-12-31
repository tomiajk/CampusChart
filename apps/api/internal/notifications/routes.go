package notifications

import (
	"context"
	"errors"
	"net/http"
	"strconv"

	"campuscharts/api/internal/httpapi"
	"campuscharts/api/internal/identity"
	"campuscharts/api/internal/modules"
	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
)

type change struct {
	Role     string `json:"role"`
	Read     *bool  `json:"read"`
	Archived *bool  `json:"archived"`
}
type cutoff struct {
	Role    string `json:"role"`
	Through string `json:"through"`
}

// Register deliberately leaves opt-out controls reachable with the inbox off.
func Register(r chi.Router, guard identity.Guard, flags modules.Set) {
	for _, route := range []struct{ flag, method, path, op string }{
		{modules.Inbox, "GET", "notifications", "list"},
		{modules.Inbox, "GET", "notifications/unread-count", "counts"},
		{modules.Inbox, "GET", "notifications/events", "stream"},
		{modules.Inbox, "PATCH", "notifications/{id}", "change"},
		{modules.Inbox, "POST", "notifications/{id}/open", "open"},
		{modules.Inbox, "POST", "notifications/read-all", "all"},
		{modules.NoticePrefs, "GET", "notification-preferences", "preferences"},
		{modules.NoticePrefs, "PATCH", "notification-preferences", "edit"},
	} {
		if !flags[route.flag] {
			continue
		}
		r.MethodFunc(route.method, "/v1/me/"+route.path, func(w http.ResponseWriter, r *http.Request) {
			var c change
			var all cutoff
			var p preferenceEdit
			switch route.op {
			case "change":
				if !httpapi.ReadJSON(w, r, &c, 512) {
					return
				}
			case "all":
				if !httpapi.ReadJSON(w, r, &all, 512) {
					return
				}
			case "edit":
				if !httpapi.ReadJSON(w, r, &p, 16384) {
					return
				}
			}
			guard(w, r, func(ctx context.Context, tx pgx.Tx, u identity.Owner) (int, any, error) {
				if route.op == "preferences" {
					return preferences(ctx, tx, u.ID, nil)
				}
				if route.op == "edit" {
					return preferences(ctx, tx, u.ID, &p)
				}
				code, v, err := inbox(ctx, tx, u.ID, r, route.op, c, all)
				if errors.Is(err, pgx.ErrNoRows) {
					return 404, nil, nil
				}
				return code, v, err
			})
		})
	}
}

// Resolve the role on every operation. Converting to fan-only hides old
// artist messages without erasing them. Account alerts have their own stream.
func inbox(ctx context.Context, tx pgx.Tx, account string, r *http.Request, op string, c change, all cutoff) (int, any, error) {
	q := r.URL.Query()
	role := q.Get("role")
	if op == "change" {
		role = c.Role
	}
	if op == "all" {
		role = all.Role
	}
	if role != "fan" && role != "artist" && role != "account" {
		return 422, nil, nil
	}
	if role == "artist" {
		var allowed bool
		if err := tx.QueryRow(ctx, "SELECT EXISTS(SELECT FROM music.artist WHERE account_id=$1)", account).Scan(&allowed); err != nil {
			return 0, nil, err
		}
		if !allowed {
			return 403, nil, nil
		}
	}
	var data raw
	switch op {
	case "counts", "stream":
		err := tx.QueryRow(ctx, `SELECT jsonb_build_object('unread',count(*) FILTER(WHERE role=$2),
 'account_unread',count(*) FILTER(WHERE role='account')) FROM notifications.notice
 WHERE account=$1 AND visible AND read_at IS NULL AND archived_at IS NULL AND created_at>now()-interval '2160 hours'`, account, role).Scan(&data)
		if op == "stream" && err == nil {
			// End each SSE snapshot after commit. EventSource reconnects with fresh
			// authentication, never holding a pooled connection or account lock open.
			return 200, http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
				w.Header().Set("Content-Type", "text/event-stream")
				_, _ = w.Write([]byte("retry: 15000\nevent: counts\ndata: " + string(data) + "\n\n"))
			}), nil
		}
		return 200, data, err
	case "list":
		limit := 20
		var cursor int64
		var err error
		if q.Has("limit") {
			limit, err = strconv.Atoi(q.Get("limit"))
			if err != nil || limit < 1 || limit > 50 {
				return 422, nil, nil
			}
		}
		if q.Has("cursor") {
			cursor, err = strconv.ParseInt(q.Get("cursor"), 10, 64)
			if err != nil || cursor < 1 {
				return 422, nil, nil
			}
		}
		for _, k := range []string{"unread", "archived"} {
			if q.Has(k) && q.Get(k) != "true" && q.Get(k) != "false" {
				return 422, nil, nil
			}
		}
		topic := q.Get("topic")
		if topic != "" && !topicAllowed(role+"."+topic) && !(role == "account" && topic == "security") {
			return 422, nil, nil
		}
		err = tx.QueryRow(ctx, listSQL, account, role, cursor, limit, topic, q.Get("unread") == "true", q.Get("archived") == "true").Scan(&data)
		return 200, data, err
	case "all":
		n, err := strconv.ParseInt(all.Through, 10, 64)
		if err != nil || n < 0 {
			return 422, nil, nil
		}
		// The client echoes the highest observed ID. Never use server time as a
		// replacement cutoff, since another device may have received newer items.
		_, err = tx.Exec(ctx, `UPDATE notifications.notice SET read_at=clock_timestamp()
 WHERE account=$1 AND role=$2 AND id<=$3 AND visible AND read_at IS NULL AND archived_at IS NULL
 AND created_at>now()-interval '2160 hours'`, account, role, n)
		return 204, nil, err
	}
	id, err := strconv.ParseInt(chi.URLParam(r, "id"), 10, 64)
	if err != nil || id < 1 {
		return 404, nil, nil
	}
	if op == "change" {
		if c.Read == nil && c.Archived == nil {
			return 422, nil, nil
		}
		tag, err := tx.Exec(ctx, `UPDATE notifications.notice SET
 read_at=CASE WHEN $4::boolean THEN coalesce(read_at,now()) WHEN NOT $4 THEN NULL ELSE read_at END,
 archived_at=CASE WHEN $5::boolean THEN coalesce(archived_at,now()) WHEN NOT $5 THEN NULL ELSE archived_at END
 WHERE account=$1 AND role=$2 AND id=$3 AND visible AND created_at>now()-interval '2160 hours'
 AND (topic<>'security' OR NOT coalesce($5,false))`, account, role, id, c.Read, c.Archived)
		if err == nil && tag.RowsAffected() == 0 {
			return 404, nil, nil
		}
		return 204, nil, err
	}
	// Only return a typed target after a fresh access check. No user-supplied
	// URLs are stored. A stale card opens the related list instead.
	err = tx.QueryRow(ctx, `WITH opened AS (
 UPDATE notifications.notice SET read_at=coalesce(read_at,now())
 WHERE account=$1 AND role=$2 AND id=$3 AND visible AND created_at>now()-interval '2160 hours' RETURNING *
 ) SELECT CASE WHEN notifications.available(n::notifications.notice) AND (template<>'followed_milestone' OR EXISTS(SELECT FROM notifications.public_milestone m WHERE m.account=n.account AND n.source='milestone:'||m.event_id)) THEN jsonb_build_object('type',target_type,'id',target,'available',true)
 ELSE jsonb_build_object('type','inbox','id',NULL,'available',false,'message','This item is no longer available.') END
 FROM opened n`, account, role, id).Scan(&data)
	return 200, data, err
}

const listSQL = `WITH own AS (
 SELECT * FROM notifications.notice WHERE account=$1 AND role=$2 AND visible AND created_at>now()-interval '2160 hours'
), page AS (
 SELECT own.id::text id,role,topic,template,priority,group_key,occurred_at,created_at,read_at,archived_at,
 ctx.position,ctx.gain,coalesce(ctx.corrected,false) corrected,
 CASE topic WHEN 'security' THEN 'Account security' WHEN 'charts' THEN 'Chart update' WHEN 'releases' THEN 'New music'
 WHEN 'awards' THEN 'Achievement update' WHEN 'corrections' THEN 'Result updated' WHEN 'submissions' THEN 'Release update'
 WHEN 'collaborations' THEN 'Collaboration invitation' WHEN 'integrations' THEN 'Music connection'
 WHEN 'reminders' THEN 'Draft reminder' ELSE 'Account update' END title,
 CASE template WHEN 'case_update' THEN 'Review a private moderation update in your case history.'
 WHEN 'followed_release' THEN 'An artist you follow published a song.'
 WHEN 'followed_milestone' THEN 'An artist you follow reached a milestone.'
 WHEN 'BadgeRevoked' THEN 'An award was revoked. Review your history.'
 WHEN 'BadgeRestored' THEN 'An award was restored.'
 WHEN 'EditionCorrected' THEN 'An official chart was corrected.'
 WHEN 'new_device' THEN 'A new device signed in to your account.'
 WHEN 'welcome' THEN 'Welcome to CampusCharts.'
 WHEN 'invitation' THEN 'Review a credit invitation.'
 ELSE CASE WHEN topic='security' THEN 'Review your account security activity.'
 ELSE 'Open to review the latest details.' END END body
 FROM own LEFT JOIN notifications.chart_context ctx ON ctx.id=own.id WHERE ($3::bigint=0 OR own.id<$3) AND ($5='' OR topic=$5) AND (NOT $6 OR read_at IS NULL)
 AND (archived_at IS NOT NULL)=$7 ORDER BY own.id DESC LIMIT $4::int+1
) SELECT jsonb_build_object('items',coalesce((SELECT jsonb_agg(t) FROM (SELECT * FROM page LIMIT $4)t),'[]'),
 'through',coalesce((SELECT max(id) FROM own),0)::text,
 'next_cursor',CASE WHEN (SELECT count(*) FROM page)>$4 THEN (SELECT id FROM page OFFSET $4-1 LIMIT 1) ELSE '' END)`
