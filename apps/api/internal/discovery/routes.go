package discovery

import (
	"context"
	_ "embed"
	"encoding/json"
	"errors"
	"net/http"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"campuscharts/api/internal/httpapi"
	"campuscharts/api/internal/identity"
	"campuscharts/api/internal/modules"
	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

//go:embed explore.sql
var exploreSQL string

//go:embed feed.sql
var feedSQL string

func respond(w http.ResponseWriter, r *http.Request, data any, err error) {
	if errors.Is(err, pgx.ErrNoRows) {
		httpapi.Error(w, r, 404)
		return
	}
	if err != nil {
		httpapi.Error(w, r, 503)
		return
	}
	httpapi.JSON(w, r, 200, data)
}

// Cleanup bounds private selection and dismissal storage. Predicates on
// reads enforce both lifetimes even when this maintenance job is delayed.
func Cleanup(ctx context.Context, db *pgxpool.Pool) error {
	_, err := db.Exec(ctx, `WITH expired AS (
 DELETE FROM discovery.selection WHERE (actor,kind,target) IN
 (SELECT actor,kind,target FROM discovery.selection WHERE selected_at<=now()-interval '24 hours'
 ORDER BY selected_at LIMIT 5000 FOR UPDATE SKIP LOCKED))
 DELETE FROM discovery.dismissal WHERE (actor,artist) IN
 (SELECT actor,artist FROM discovery.dismissal WHERE until_at<=now() LIMIT 5000 FOR UPDATE SKIP LOCKED)`)
	return err
}

// Register leaves the public catalogue usable with no identity configuration.
// Private operations reuse M01's transaction and CSRF checks.
func Register(r chi.Router, db *pgxpool.Pool, guard identity.Guard, flags modules.Set) {
	if flags[modules.Search] {
		r.Get("/v1/search", search(db, flags, false))
	}
	if flags[modules.Suggest] {
		r.Get("/v1/search/suggestions", search(db, flags, true))
	}
	for _, route := range []struct {
		on     bool
		path   string
		filter string
	}{
		{flags.Discovery(), "/v1/explore", ""},
		{flags[modules.Discover], "/v1/institutions/{id}/highlights", "institution"},
		{flags[modules.Genres], "/v1/genres/{id}", "genre"},
	} {
		if !route.on {
			continue
		}
		r.Get(route.path, func(w http.ResponseWriter, r *http.Request) {
			school := r.URL.Query().Get("institution")
			if route.filter == "institution" {
				school = chi.URLParam(r, "id")
			}
			// Query parameters must respect the same boundary as the dedicated route.
			if school != "" && !flags[modules.Discover] {
				httpapi.Error(w, r, 404)
				return
			}
			if school != "" && !uuid.MatchString(school) {
				httpapi.Error(w, r, 422)
				return
			}
			var genre int64
			if raw := chi.URLParam(r, "id"); route.filter == "genre" {
				n, err := strconv.ParseInt(raw, 10, 32)
				if err != nil || n <= 0 {
					httpapi.Error(w, r, 422)
					return
				}
				genre = n
			}
			clean := r.URL.Query().Get("clean")
			if clean != "" && clean != "true" && clean != "false" {
				httpapi.Error(w, r, 422)
				return
			}
			var data json.RawMessage
			// Pass only enabled names. JSON key existence alone would treat false as on.
			err := db.QueryRow(r.Context(), exploreSQL, school, genre, clean == "true", flags.Public()).Scan(&data)
			respond(w, r, data, err)
		})
	}
	for _, route := range []struct{ flag, method, path, op string }{
		{modules.ForYou, "GET", "me/discovery", "feed"},
		{modules.Following, "GET", "me/following", "following"},
		{modules.ForYou, "POST", "me/dismissals", "dismiss"},
		{modules.ForYou, "DELETE", "me/dismissals/{id}", "undo"},
		{modules.ForYou, "DELETE", "me/dismissals", "reset"},
		{modules.Trends, "POST", "me/search-selections", "select"},
		{modules.Editorial, "POST", "staff/discovery-picks", "pick"},
		{modules.Editorial, "GET", "staff/discovery-picks/{id}", "preview"},
		{modules.Editorial, "POST", "staff/discovery-picks/{id}/approve", "approve"},
	} {
		if !flags[route.flag] {
			continue
		}
		r.MethodFunc(route.method, "/v1/"+route.path, func(w http.ResponseWriter, r *http.Request) {
			var body input
			if route.method == "POST" && route.op != "approve" && !httpapi.ReadJSON(w, r, &body, 4096) {
				return
			}
			guard(w, r, func(ctx context.Context, tx pgx.Tx, u identity.Owner) (int, any, error) {
				code, v, err := run(ctx, tx, u, r, route.op, body)
				if errors.Is(err, pgx.ErrNoRows) {
					return 404, nil, nil
				}
				return code, v, err
			})
		})
	}
}

type input struct {
	Kind   string    `json:"kind"`
	ID     string    `json:"id"`
	Reason string    `json:"reason"`
	Start  time.Time `json:"start"`
	End    time.Time `json:"end"`
}

func run(ctx context.Context, tx pgx.Tx, u identity.Owner, r *http.Request, op string, b input) (int, any, error) {
	var suspended bool
	if err := tx.QueryRow(ctx, "SELECT EXISTS(SELECT FROM profiles.owner WHERE account_id=$1 AND suspended)", u.ID).Scan(&suspended); err != nil {
		return 0, nil, err
	}
	if suspended {
		return 403, nil, nil
	}
	var data json.RawMessage
	id := chi.URLParam(r, "id")
	if id != "" && !uuid.MatchString(id) {
		return 404, nil, nil
	}
	switch op {
	case "feed":
		school := r.URL.Query().Get("institution")
		if school != "" && !uuid.MatchString(school) {
			return 422, nil, nil
		}
		err := tx.QueryRow(ctx, feedSQL, u.ID, school).Scan(&data)
		return 200, data, err
	case "following":
		err := tx.QueryRow(ctx, followingSQL, u.ID).Scan(&data)
		return 200, data, err
	case "dismiss":
		if !uuid.MatchString(b.ID) {
			return 422, nil, nil
		}
		tag, err := tx.Exec(ctx, `INSERT INTO discovery.dismissal(actor,artist)
 SELECT $1,id FROM music.artist WHERE id=$2 AND account_id<>$1
 ON CONFLICT(actor,artist) DO UPDATE SET until_at=excluded.until_at`, u.ID, b.ID)
		if err == nil && tag.RowsAffected() == 0 {
			return 404, nil, nil
		}
		return 204, nil, err
	case "undo", "reset":
		_, err := tx.Exec(ctx, "DELETE FROM discovery.dismissal WHERE actor=$1 AND ($2='' OR artist::text=$2)", u.ID, id)
		return 204, nil, err
	case "select":
		if !b.valid() {
			return 422, nil, nil
		}
		agent := strings.ToLower(r.UserAgent())
		for _, marker := range []string{"bot", "crawler", "spider", "headless"} {
			if strings.Contains(agent, marker) {
				return 204, nil, nil
			}
		}
		// A unique actor/entity key prevents repeat taps from inflating popularity.
		// A quarantine is sticky across retries. No search text is accepted here.
		_, err := tx.Exec(ctx, `INSERT INTO discovery.selection(actor,kind,target)
 SELECT $1,t.kind,t.target::uuid FROM engagement.target t LEFT JOIN engagement.preference p ON p.actor=$1
 WHERE t.kind=$2 AND t.target=$3 AND t.owner IS DISTINCT FROM $1
 AND coalesce((p.settings->>'search_history')::boolean,true)
 AND NOT EXISTS(SELECT FROM music.catalogue s JOIN music.credit c ON (s.id,s.num)=(c.song,c.num)
 JOIN profiles.artist a ON a.id=c.artist WHERE t.kind='song' AND s.id::text=t.target AND c.accepted AND a.account_id=$1)
 ON CONFLICT(actor,kind,target) DO UPDATE SET selected_at=excluded.selected_at`, u.ID, b.Kind, b.ID)
		return 204, nil, err
	}
	if !u.Staff || !u.Fresh {
		return 403, nil, nil
	}
	switch op {
	case "pick":
		b.Reason = strings.TrimSpace(b.Reason)
		if !b.valid() || b.Reason == "" || strings.ContainsRune(b.Reason, 0) || utf8.RuneCountInString(b.Reason) > 500 || b.Start.IsZero() || !b.End.After(b.Start) || b.End.Sub(b.Start) > 168*time.Hour {
			return 422, nil, nil
		}
		err := tx.QueryRow(ctx, `INSERT INTO discovery.pick(kind,target,reason,starts_at,ends_at,author)
 SELECT kind,id,$3,$4,$5,$6 FROM discovery.document WHERE kind=$1 AND id=$2 AND $5::timestamptz>now() RETURNING id`, b.Kind, b.ID, b.Reason, b.Start, b.End, u.ID).Scan(&id)
		return 201, object{"id": id}, err
	case "preview":
		err := tx.QueryRow(ctx, `SELECT to_jsonb(p)||jsonb_build_object('name',d.name) FROM discovery.pick p JOIN discovery.document d ON d.id=p.target AND d.kind=p.kind WHERE p.id=$1`, id).Scan(&data)
		return 200, data, err
	default:
		// One conditional write handles races between reviewers and expiry.
		tag, err := tx.Exec(ctx, `UPDATE discovery.pick p SET reviewer=$2,approved_at=clock_timestamp()
 FROM discovery.document d WHERE p.id=$1 AND p.author<>$2 AND p.approved_at IS NULL AND p.ends_at>now()
 AND d.id=p.target AND d.kind=p.kind`, id, u.ID)
		if err == nil && tag.RowsAffected() == 0 {
			return 409, nil, nil
		}
		return 204, nil, err
	}
}

func (b input) valid() bool {
	return uuid.MatchString(b.ID) && (b.Kind == "artist" || b.Kind == "song" || b.Kind == "institution")
}

const followingSQL = `SELECT coalesce(jsonb_agg(t),'[]') FROM (
 SELECT s.id,s.name,s.published_at FROM discovery.song s WHERE NOT s.explicit
 AND EXISTS(SELECT FROM engagement.relationship f WHERE f.actor=$1 AND f.action='follow'
 AND (f.kind='artist' AND f.target=ANY(s.primaries::text[]) OR f.kind='genre' AND f.target=ANY(s.genres::text[])
 OR f.kind='institution' AND f.target=ANY(s.institutions::text[])))
 AND NOT EXISTS(SELECT FROM engagement.exclusion x JOIN music.credit c ON c.artist::text=x.artist
 WHERE x.actor=$1 AND c.song=s.id AND c.num=s.num AND c.accepted)
 ORDER BY s.published_at DESC,s.id LIMIT 10)t`
