// Package membership owns the Nigerian directory and self-declared, dated
// artist affiliations. A directory listing is never proof of enrollment.
package membership

import (
	"context"
	"errors"
	"net/http"
	"strings"
	"time"

	"campuscharts/api/internal/httpapi"
	"campuscharts/api/internal/identity"
	"campuscharts/api/internal/modules"
	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

type department struct {
	Faculty string `json:"faculty"`
	Name    string `json:"name"`
}
type registration struct {
	Name        string       `json:"name"`
	Initials    string       `json:"initials"`
	State       string       `json:"state"`
	Kind        string       `json:"kind"`
	Country     string       `json:"country"`
	Aliases     []string     `json:"aliases"`
	Domains     []string     `json:"domains"`
	Departments []department `json:"departments"`
}
type request struct {
	Name  string `json:"name"`
	State string `json:"state"`
}
type transfer struct {
	Institution string `json:"institution_id"`
	Version     int64  `json:"version"`
}

// Register keeps public search independent of the write and lookup paths.
func Register(r chi.Router, p *pgxpool.Pool, guard identity.Guard, enabled modules.Set) {
	if enabled[modules.Directory] {
		r.Get("/v1/institutions", directory(p))
		r.Get("/v1/institutions/{id}", directory(p))
	}
	if enabled[modules.Membership] {
		r.Post("/v1/me/transfers", post(guard, move))
		r.Post("/v1/me/institution-requests", post(guard, missing))
		r.Get("/v1/admin/institutions", requests(guard))
		r.Post("/v1/admin/institutions", post(guard, register))
		r.Delete("/v1/admin/institutions/{id}", func(w http.ResponseWriter, r *http.Request) {
			guard(w, r, func(ctx context.Context, tx pgx.Tx, owner identity.Owner) (int, any, error) {
				if !owner.Staff || !owner.Fresh {
					return 403, nil, nil
				}
				id := chi.URLParam(r, "id")
				tag, e := tx.Exec(ctx, "UPDATE membership.institution SET retired_at=now() WHERE id::text=$1 AND retired_at IS NULL", id)
				if e != nil || tag.RowsAffected() == 0 {
					return 404, nil, e
				}
				return 204, nil, event(ctx, tx, id, owner.ID, "InstitutionRetired")
			})
		})
	}
}

func post[T any](guard identity.Guard, act func(context.Context, pgx.Tx, identity.Owner, T) (int, any, error)) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		var in T
		if !httpapi.ReadJSON(w, r, &in, 16384) {
			return
		}
		guard(w, r, func(ctx context.Context, tx pgx.Tx, owner identity.Owner) (int, any, error) {
			return act(ctx, tx, owner, in)
		})
	}
}

func directory(p *pgxpool.Pool) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		id := chi.URLParam(r, "id")
		q := strings.TrimSpace(r.URL.Query().Get("q"))
		after := r.URL.Query().Get("cursor")
		if len(q) > 160 || len(after) > 64 {
			httpapi.Error(w, r, 422)
			return
		}
		rows, err := p.Query(r.Context(), `SELECT jsonb_build_object('id',i.id,'name',name,'initials',initials,'aliases',aliases,
 'state',state,'country',country,'kind',kind,'departments',
 coalesce((SELECT jsonb_agg(jsonb_build_object('id',d.id,'faculty',d.faculty,'name',d.name) ORDER BY d.faculty,d.name)
 FROM membership.department d WHERE d.institution_id=i.id),'[]'::jsonb))
 FROM membership.institution i WHERE retired_at IS NULL AND
 (($1<>'' AND id::text=$1) OR ($1='' AND id::text>$3 AND
 ($2='' OR to_tsvector('simple',name||' '||initials) @@ plainto_tsquery('simple',$2)
 OR strpos(lower(name),lower($2))>0 OR strpos(lower(initials),lower($2))>0
 OR EXISTS(SELECT FROM unnest(aliases) a WHERE strpos(lower(a),lower($2))>0))))
 ORDER BY id LIMIT 26`, id, q, after)
		if err != nil {
			httpapi.Error(w, r, 503)
			return
		}
		items, err := pgx.CollectRows(rows, pgx.RowTo[map[string]any])
		if err != nil {
			httpapi.Error(w, r, 503)
			return
		}
		if id != "" {
			if len(items) == 0 {
				httpapi.Error(w, r, 404)
				return
			}
			httpapi.JSON(w, r, 200, items[0])
			return
		}
		cursor := ""
		if len(items) > 25 {
			cursor = items[24]["id"].(string)
			items = items[:25]
		}
		httpapi.JSON(w, r, 200, map[string]any{"items": items, "next_cursor": cursor})
	}
}

// Group matching suggestions without exposing the requesting accounts.
// Registration (including a matching alias) removes a name from this queue.
func requests(guard identity.Guard) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		guard(w, r, func(ctx context.Context, tx pgx.Tx, o identity.Owner) (int, any, error) {
			if !o.Staff {
				return 403, nil, nil
			}
			cursor := r.URL.Query().Get("cursor")
			if len(cursor) > 64 {
				return 422, nil, nil
			}
			rows, err := tx.Query(ctx, `SELECT min(q.id::text) AS cursor,min(trim(q.name)) AS name,min(trim(q.state)) AS state
 FROM membership.request q WHERE NOT EXISTS (
 SELECT FROM membership.institution i WHERE lower(i.name)=lower(trim(q.name))
 OR EXISTS (SELECT FROM unnest(i.aliases) a WHERE lower(a)=lower(trim(q.name))))
 GROUP BY lower(trim(q.name)),lower(trim(q.state))
 HAVING min(q.id::text)>$1 ORDER BY 1 LIMIT 26`, cursor)
			if err != nil {
				return 0, nil, err
			}
			type suggestion struct {
				Cursor string `json:"-"`
				Name   string `json:"name"`
				State  string `json:"state"`
			}
			items, err := pgx.CollectRows(rows, pgx.RowToStructByPos[suggestion])
			if err != nil {
				return 0, nil, err
			}
			next := ""
			if len(items) > 25 {
				next = items[24].Cursor
				items = items[:25]
			}
			return 200, map[string]any{"items": items, "next_cursor": next}, nil
		})
	}
}

func valid(v string) bool { return strings.TrimSpace(v) != "" && len(v) <= 180 }

func missing(ctx context.Context, tx pgx.Tx, o identity.Owner, in request) (int, any, error) {
	if !valid(in.Name) || !valid(in.State) {
		return 422, nil, nil
	}
	_, err := tx.Exec(ctx, "INSERT INTO membership.request(account_id,name,state) VALUES($1,$2,$3) ON CONFLICT DO NOTHING", o.ID, in.Name, in.State)
	return 202, nil, err
}

func register(ctx context.Context, tx pgx.Tx, o identity.Owner, in registration) (int, any, error) {
	if !o.Staff || !o.Fresh {
		return 403, nil, nil
	}
	if in.Country != "" && in.Country != "NG" || !valid(in.Name) || !valid(in.State) || !valid(in.Initials) {
		return 422, nil, nil
	}
	switch in.Kind {
	case "university", "polytechnic", "college_of_education", "monotechnic", "open_distance", "specialized":
	default:
		return 422, nil, nil
	}
	var id string
	err := tx.QueryRow(ctx, `INSERT INTO membership.institution(name,initials,state,kind,aliases,domains,registered_by)
 VALUES($1,$2,$3,$4,coalesce($5::text[],'{}'),coalesce($6::text[],'{}'),$7) RETURNING id::text`, in.Name, in.Initials, in.State, in.Kind, in.Aliases, in.Domains, o.ID).Scan(&id)
	if err != nil {
		return 0, nil, err
	}
	for _, d := range in.Departments {
		if !valid(d.Name) || !valid(d.Faculty) {
			return 422, nil, nil
		}
		if _, err = tx.Exec(ctx, "INSERT INTO membership.department(institution_id,faculty,name) VALUES($1,$2,$3)", id, d.Faculty, d.Name); err != nil {
			return 0, nil, err
		}
	}
	return 201, map[string]string{"id": id}, event(ctx, tx, id, o.ID, "InstitutionRegistered")
}

// Active locks the selection against concurrent retirement until commit.
func Active(ctx context.Context, tx pgx.Tx, id string) (bool, error) {
	var key string
	err := tx.QueryRow(ctx, "SELECT id::text FROM membership.institution WHERE id::text=$1 AND retired_at IS NULL FOR SHARE", id).Scan(&key)
	if errors.Is(err, pgx.ErrNoRows) {
		return false, nil
	}
	return err == nil, err
}

// At resolves a frozen competition period using its start, never today's profile.
func At(ctx context.Context, tx pgx.Tx, artist string, start time.Time) (string, error) {
	var id string
	err := tx.QueryRow(ctx, "SELECT institution_id::text FROM membership.period WHERE artist_id=$1 AND tstzrange(starts_at,ends_at,'[)') @> $2::timestamptz", artist, start).Scan(&id)
	return id, err
}

// Join opens an interval after Active has checked its target in this transaction.
func Join(ctx context.Context, tx pgx.Tx, artist, institution, owner string) error {
	_, err := tx.Exec(ctx, "INSERT INTO membership.period(artist_id,institution_id) VALUES($1,$2)", artist, institution)
	if err != nil {
		return err
	}
	return event(ctx, tx, artist, owner, "MembershipChanged")
}

func event(ctx context.Context, tx pgx.Tx, id, actor, kind string) error {
	_, err := tx.Exec(ctx, "INSERT INTO profiles.event(subject,actor,event,source,request_id) VALUES($1,$2,$3,'membership',$4)", id, actor, kind, httpapi.RequestID(ctx))
	return err
}

func move(ctx context.Context, tx pgx.Tx, o identity.Owner, in transfer) (int, any, error) {
	var artist string
	var version int64
	err := tx.QueryRow(ctx, `SELECT a.id::text,p.version FROM profiles.artist a JOIN profiles.owner p USING(account_id)
 WHERE a.account_id=$1 AND NOT suspended AND (inactive_since IS NULL OR EXISTS(
 SELECT FROM membership.period old JOIN membership.institution i ON i.id=old.institution_id
 WHERE old.artist_id=a.id AND old.ends_at IS NULL AND i.retired_at IS NOT NULL)) FOR UPDATE`, o.ID).Scan(&artist, &version)
	if errors.Is(err, pgx.ErrNoRows) {
		return 404, nil, nil
	}
	if err != nil {
		return 0, nil, err
	}
	if version != in.Version {
		return 409, nil, nil
	}
	if ok, e := Active(ctx, tx, in.Institution); !ok || e != nil {
		return 422, nil, e
	}
	// PostgreSQL now() is stable throughout a transaction. The previous
	// interval closes at exactly the instant the next one opens.
	tag, err := tx.Exec(ctx, `UPDATE membership.period SET ends_at=now() WHERE artist_id=$1 AND ends_at IS NULL
 AND institution_id<>$2 AND starts_at<=now()-interval '2160 hours'`, artist, in.Institution)
	if err != nil || tag.RowsAffected() != 1 {
		return 409, nil, err
	}
	if err = Join(ctx, tx, artist, in.Institution, o.ID); err != nil {
		return 0, nil, err
	}
	if _, err = tx.Exec(ctx, "UPDATE profiles.artist SET department_id=NULL WHERE id=$1", artist); err != nil {
		return 0, nil, err
	}
	_, err = tx.Exec(ctx, "UPDATE profiles.owner SET version=version+1 WHERE account_id=$1", o.ID)
	return 200, map[string]int64{"version": version + 1}, err
}
