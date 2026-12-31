package music

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"strconv"
	"strings"

	"campuscharts/api/internal/httpapi"
	"campuscharts/api/internal/identity"
	"campuscharts/api/internal/modules"
	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

type service struct {
	db      *pgxpool.Pool
	guard   identity.Guard
	enabled modules.Set
	store   Objects
}

// Register keeps public reads independent from private authoring and review.
// Disabling submissions never unpublishes existing songs.
func Register(r chi.Router, db *pgxpool.Pool, guard identity.Guard, flags modules.Set, store Objects) {
	svc := service{db, guard, flags, store}
	if flags[modules.Music] {
		r.Get("/v1/songs", svc.public)
		r.Get("/v1/songs/{id}", svc.public)
		if flags[modules.Artwork] {
			r.Get("/v1/songs/{id}/artwork", svc.publicArt)
		}
	}
	if flags[modules.Music] || flags[modules.Drafts] || flags[modules.Review] {
		r.Get("/v1/music/terms", svc.public)
	}
	if flags[modules.Artwork] && flags[modules.Drafts] {
		r.Post("/v1/me/artwork", httpapi.Limit(2, http.HandlerFunc(svc.upload)))
	}
	for _, route := range []struct{ flag, method, path, op string }{
		{modules.Drafts, "POST", "me/songs", "create"},
		{modules.Drafts, "GET", "me/songs", "list"},
		{modules.Drafts, "GET", "me/songs/{id}", "detail"},
		{modules.Drafts, "PATCH", "me/songs/{id}", "edit"},
		{modules.Drafts, "DELETE", "me/songs/{id}", "delete"},
		{modules.Drafts, "POST", "me/songs/{id}/archive", "archive"},
		{modules.Drafts, "POST", "me/songs/{id}/restore", "restore"},
		{modules.Drafts, "GET", "me/music-invitations", "invites"},
		{modules.Drafts, "POST", "me/music-invitations/{id}", "respond"},
		{modules.Submissions, "POST", "me/songs/{id}/submit", "submit"},
		{modules.Submissions, "POST", "me/submissions/{id}/withdraw", "withdraw"},
		{modules.Scheduling, "POST", "me/submissions/{id}/cancel", "cancel"},
		{modules.Review, "GET", "staff/submissions", "queue"},
		{modules.Review, "GET", "staff/submissions/{id}", "review"},
		{modules.Review, "POST", "staff/submissions/{id}/start", "start"},
		{modules.Review, "POST", "staff/submissions/{id}/decisions", "decide"},
		{modules.Review, "GET", "staff/submissions/{id}/artwork", "preview"},
	} {
		if !flags[route.flag] || route.op == "preview" && !flags[modules.Artwork] {
			continue
		}
		r.MethodFunc(route.method, "/v1/"+route.path, func(w http.ResponseWriter, r *http.Request) {
			id := chi.URLParam(r, "id")
			if id != "" && !uuid.MatchString(id) {
				httpapi.Error(w, r, 404)
				return
			}
			var c command
			if r.Method != "GET" && !httpapi.ReadJSON(w, r, &c, 64<<10) {
				return
			}
			svc.guard(w, r, func(ctx context.Context, tx pgx.Tx, user identity.Owner) (int, any, error) {
				a := action{ctx: ctx, tx: tx, user: user}
				code, body, err := svc.run(a, route.op, id, c, page(r))
				switch {
				case errors.Is(err, invalid):
					return 422, nil, nil
				case errors.Is(err, limited):
					return 429, nil, nil
				case errors.Is(err, pgx.ErrNoRows):
					return 404, nil, nil
				}
				return code, body, err
			})
		})
	}
}

func page(r *http.Request) int {
	n, err := strconv.Atoi(r.URL.Query().Get("offset"))
	if err != nil || n < 0 {
		return 0
	}
	return n
}
func (s service) run(a action, op, id string, c command, offset int) (int, any, error) {
	// Resolve authority inside the transaction. Route switches control availability only.
	if op == "queue" || op == "review" || op == "preview" || op == "start" || op == "decide" {
		if !a.user.Staff || !a.user.Fresh {
			return 403, nil, nil
		}
	} else if err := a.row("SELECT id::text FROM music.artist WHERE account_id=$1", a.user.ID).Scan(&a.artist); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return 403, nil, nil
		}
		return 0, nil, err
	}
	switch op {
	case "create":
		return a.create(c)
	case "list":
		return a.read(`SELECT coalesce(jsonb_agg(t),'[]') FROM (SELECT id,version,head,published,archived,updated_at,warned_at FROM music.song WHERE artist=$1 ORDER BY updated_at DESC,id LIMIT 50 OFFSET $2)t`, a.artist, offset)
	case "detail":
		return a.read(`SELECT jsonb_build_object('id',s.id,'version',version,'archived',archived,'updated_at',s.updated_at,'warned_at',warned_at,'published',published,'head',head,'metadata',metadata,
 'submissions',coalesce((SELECT jsonb_agg(jsonb_build_object('id',p.id,'revision',p.num,'state',state,'reason',reason,'publish_at',publish_at) ORDER BY submitted_at DESC)
 FROM music.submission p LEFT JOIN music.review v ON v.submission=p.id WHERE p.song=s.id),'[]'),
 'credits',(SELECT jsonb_agg(c ORDER BY position) FROM music.credit c WHERE c.song=s.id AND c.num=head))
 FROM music.song s JOIN music.revision r ON (s.id,s.head)=(r.song,r.num) WHERE s.id=$1 AND artist=$2`, id, a.artist)
	case "invites":
		return a.read(`SELECT coalesce(jsonb_agg(t),'[]') FROM (SELECT s.id,s.artist,s.version,c.role,c.expires,r.metadata->>'title' title FROM music.credit c
 JOIN music.song s ON (s.id,s.head)=(c.song,c.num) JOIN music.revision r USING(song,num)
 WHERE c.artist=$1 AND accepted IS NULL AND expires>now() ORDER BY expires,s.id LIMIT 50 OFFSET $2)t`, a.artist, offset)
	case "queue":
		return a.read(`SELECT coalesce(jsonb_agg(t),'[]') FROM (SELECT p.id,p.song,s.version,p.state,p.submitted_at FROM music.submission p JOIN music.song s ON s.id=p.song WHERE p.state IN ('submitted','in_review') ORDER BY submitted_at,p.id LIMIT 50 OFFSET $1)t`, offset)
	case "review":
		return a.read(reviewSQL, id)
	case "preview":
		var art string
		if err := a.row("SELECT artwork::text FROM music.submission JOIN music.revision USING(song,num) WHERE id=$1 AND artwork IS NOT NULL", id).Scan(&art); err != nil {
			return 0, nil, err
		}
		return 200, s.image(art), nil
	}
	return a.change(op, id, c, s.enabled[modules.Scheduling])
}

// Matches are evidence for a human reviewer, never automatic merges. Screen
// private heads as well as published versions with unpublished replacements.
const reviewSQL = `SELECT jsonb_build_object('submission',p,'artist',s.artist,'metadata',r.metadata,'version',s.version,
 'possible_duplicates',coalesce((SELECT jsonb_agg(DISTINCT other.id)
 FROM music.song other JOIN music.revision x ON x.song=other.id AND x.num IN (other.head,other.published)
 WHERE other.id<>s.id AND (x.metadata->>'isrc'=r.metadata->>'isrc' OR x.artwork=r.artwork OR
 (lower(x.metadata->>'title')=lower(r.metadata->>'title') AND (other.artist=s.artist OR
 x.metadata->>'duration_seconds'=r.metadata->>'duration_seconds' OR x.metadata->>'release_date'=r.metadata->>'release_date')))),'[]'))
 FROM music.submission p JOIN music.song s ON s.id=p.song JOIN music.revision r ON (r.song,r.num)=(p.song,p.num) WHERE p.id=$1`

// Construct public metadata explicitly. Adding a new private field to the
// draft type must never expose it via discovery or the single-song route.
const publicSQL = `SELECT jsonb_build_object('id',id,'artist_id',artist,'published_at',published_at,
 'metadata',(SELECT jsonb_object_agg(key,value) FROM jsonb_each(metadata) WHERE key IN
 ('title','genres','languages','release_date','original_date','explicit','version_type','description','isrc','duration_seconds','label','producers','songwriters','composer','related_song_id')),
 'credits',(SELECT jsonb_agg(jsonb_strip_nulls(jsonb_build_object('role',c.role,'artist_id',a.id,'name',coalesce(a.username,c.name))) ORDER BY position)
 FROM music.credit c LEFT JOIN music.artist a ON a.id=c.artist WHERE c.song=s.id AND c.num=s.num AND accepted AND (a.id IS NOT NULL OR c.name IS NOT NULL))) item
 FROM music.catalogue s `

func (s service) public(w http.ResponseWriter, r *http.Request) {
	q := r.URL.Query()
	var b json.RawMessage
	var row pgx.Row
	switch id := chi.URLParam(r, "id"); {
	case strings.HasSuffix(r.URL.Path, "/terms"):
		row = s.db.QueryRow(r.Context(), "SELECT coalesce(jsonb_agg(t ORDER BY id),'[]') FROM music.term t WHERE NOT retired")
	case id != "":
		if !uuid.MatchString(id) {
			httpapi.Error(w, r, 404)
			return
		}
		row = s.db.QueryRow(r.Context(), publicSQL+" WHERE id=$1", id)
	default:
		if len(q.Get("q")) > 200 || q.Get("campus") != "" && !uuid.MatchString(q.Get("campus")) {
			httpapi.Error(w, r, 400)
			return
		}
		row = s.db.QueryRow(r.Context(), `SELECT coalesce(jsonb_agg(item),'[]') FROM (`+publicSQL+`
 WHERE ($1='' OR to_tsvector('simple',metadata->>'title') @@ plainto_tsquery('simple',$1))
 AND ($2='' OR EXISTS(SELECT FROM music.campus WHERE song=s.id AND institution_id=nullif($2,'')::uuid))
 AND ($3 OR metadata->>'explicit'='false')
 ORDER BY metadata->>'release_date' DESC,id LIMIT 50 OFFSET $4)t`, q.Get("q"), q.Get("campus"), q.Get("explicit") == "true", page(r))
	}
	if err := row.Scan(&b); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			httpapi.Error(w, r, 404)
		} else {
			httpapi.Error(w, r, 503)
		}
		return
	}
	httpapi.JSON(w, r, 200, b)
}
