package integrations

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"regexp"
	"strconv"

	"campuscharts/api/internal/config"
	"campuscharts/api/internal/httpapi"
	"campuscharts/api/internal/identity"
	"campuscharts/api/internal/modules"
	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

var uuid = regexp.MustCompile("^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$")

type service struct {
	db        *pgxpool.Pool
	guard     identity.Guard
	flags     modules.Set
	cfg       config.Providers
	adapter   Adapter
	providers []string
}
type action struct {
	*service
	ctx    context.Context
	tx     pgx.Tx
	owner  identity.Owner
	artist string
}
type input struct {
	URL         string `json:"url"`
	Claim       string `json:"claim_id"`
	Version     int    `json:"version"`
	Declaration bool   `json:"declaration"`
	Evidence    string `json:"evidence"`
	Decision    string `json:"decision"`
	Reason      string `json:"reason"`
	Category    string `json:"category"`
	Channel     string `json:"channel_id"`
	Connection  string `json:"connection_id"`
	Video       string `json:"video_id"`
}
type object = map[string]any

// Register leaves M05 fully usable with no provider credentials configured.
func Register(r chi.Router, db *pgxpool.Pool, guard identity.Guard, flags modules.Set, cfg config.Providers, adapter Adapter) {
	s := &service{db: db, guard: guard, flags: flags, cfg: cfg, adapter: adapter}
	for _, p := range []string{"youtube", "apple", "spotify", "soundcloud", "audiomack"} {
		if flags["integrations."+p] {
			s.providers = append(s.providers, p)
		}
	}
	if flags[modules.SongLinks] && flags[modules.Music] {
		r.Get("/v1/songs/{id}/links", s.listen)
	}
	for _, route := range []struct{ flag, method, path, op string }{
		{modules.SongLinks, "POST", "me/songs/{id}/links/preview", "preview"},
		{modules.SongLinks, "POST", "me/songs/{id}/links", "confirm"},
		{modules.SongLinks, "GET", "me/songs/{id}/links", "mine"},
		{modules.SongLinks, "POST", "me/links/{id}/prefer", "prefer"},
		{modules.SongLinks, "DELETE", "me/links/{id}", "remove"},
		{modules.SongLinks, "POST", "links/{id}/reports", "report"},
		{modules.Claims, "GET", "staff/links", "queue"},
		{modules.Claims, "POST", "staff/links/{id}/decisions", "review"},
		{modules.Connections, "GET", "me/connections", "connections"},
		{modules.Connections, "POST", "me/connections/youtube", "start"},
		{modules.Connections, "GET", "connections/youtube/callback", "callback"},
		{modules.Connections, "DELETE", "me/connections/youtube", "disconnect"},
		{modules.Connections, "POST", "me/connections/youtube/primary", "primary"},
		{modules.Analytics, "POST", "me/links/{id}/analytics", "enable"},
		{modules.Analytics, "GET", "me/links/{id}/analytics", "stats"},
		{modules.Analytics, "DELETE", "me/links/{id}/analytics", "disable"},
		{modules.ManualRefresh, "POST", "me/links/{id}/refresh", "refresh"},
		{modules.Imports, "POST", "me/connections/youtube/preview", "import"},
	} {
		// Keep owner cleanup available when provider access is paused.
		management := guard != nil && (route.op == "disconnect" || route.op == "connections" || route.op == "disable")
		if !flags[route.flag] && !management || route.op == "report" && !flags[modules.Music] {
			continue
		}
		r.MethodFunc(route.method, "/v1/"+route.path, func(w http.ResponseWriter, r *http.Request) {
			id := chi.URLParam(r, "id")
			if id != "" && !uuid.MatchString(id) {
				httpapi.Error(w, r, 404)
				return
			}
			var in input
			if r.Method != "GET" && route.op != "disable" && route.op != "refresh" && !httpapi.ReadJSON(w, r, &in, 8192) {
				return
			}
			s.guard(w, r, func(ctx context.Context, tx pgx.Tx, user identity.Owner) (int, any, error) {
				a := action{s, ctx, tx, user, ""}
				code, body, err := a.run(r, route.op, id, in)
				if errors.Is(err, pgx.ErrNoRows) {
					return 404, nil, nil
				}
				return code, body, err
			})
		})
	}
}

func (a action) row(sql string, args ...any) pgx.Row { return a.tx.QueryRow(a.ctx, sql, args...) }
func (a action) read(sql string, args ...any) (int, any, error) {
	var raw json.RawMessage
	err := a.row(sql, args...).Scan(&raw)
	return 200, raw, err
}

func (a action) run(r *http.Request, op, id string, in input) (int, any, error) {
	offset, err := strconv.Atoi(r.URL.Query().Get("offset"))
	if err != nil || offset < 0 {
		offset = 0
	}
	switch op {
	case "review", "queue":
		if !a.owner.Fresh || !a.owner.Staff {
			return 403, nil, nil
		}
		if op == "queue" {
			return a.read(queueSQL, a.providers, offset)
		}
		return a.change(op, id, in)
	case "report":
		return a.report(id, in.Category)
	}
	// Derive the artist from M01. A disabled or suspended profile can still
	// disconnect a grant, but cannot connect, import, or add destinations.
	q := "SELECT id::text FROM music.artist WHERE account_id=$1"
	if op == "remove" || op == "disable" || op == "disconnect" || op == "connections" {
		q = "SELECT id::text FROM profiles.artist WHERE account_id=$1"
	}
	if err = a.row(q, a.owner.ID).Scan(&a.artist); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return 403, nil, nil
		}
		return 0, nil, err
	}
	switch op {
	case "preview", "mine", "confirm":
		var owned bool
		if err = a.row("SELECT EXISTS(SELECT FROM music.song WHERE id=$1 AND artist=$2)", id, a.artist).Scan(&owned); err != nil {
			return 0, nil, err
		}
		if !owned {
			return 404, nil, nil
		}
		if op == "mine" {
			return a.read(ownerSQL, id, offset)
		}
		if op == "preview" {
			return a.preview(id, in.URL)
		}
		if !uuid.MatchString(in.Claim) || !in.Declaration {
			return 422, nil, nil
		}
		return a.confirm(id, in)
	case "enable", "stats", "disable", "refresh":
		return a.analytics(op, id, in)
	case "prefer", "remove":
		return a.change(op, id, in)
	default:
		return a.account(r, op, in)
	}
}

func (s *service) listen(w http.ResponseWriter, r *http.Request) {
	id := chi.URLParam(r, "id")
	if !uuid.MatchString(id) {
		httpapi.Error(w, r, 404)
		return
	}
	// Use the approved catalogue as the parent. Empty results on visible songs
	// are different from hidden drafts or archived releases.
	var body json.RawMessage
	err := s.db.QueryRow(r.Context(), `SELECT coalesce((SELECT jsonb_agg(l ORDER BY (provider=$2) DESC,preferred DESC,id)
 FROM integrations.public_link l WHERE l.song=s.id AND provider=ANY($3::text[])),'[]')
 FROM music.catalogue s WHERE s.id=$1`, id, r.URL.Query().Get("provider"), s.providers).Scan(&body)
	if errors.Is(err, pgx.ErrNoRows) {
		httpapi.Error(w, r, 404)
		return
	}
	if err != nil {
		httpapi.Error(w, r, 503)
		return
	}
	httpapi.JSON(w, r, 200, body)
}
