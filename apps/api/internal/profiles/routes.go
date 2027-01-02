package profiles

import (
	"context"
	"errors"
	"net/http"
	"strconv"
	"strings"

	"campuscharts/api/internal/httpapi"
	"campuscharts/api/internal/identity"
	"campuscharts/api/internal/integrations"
	"campuscharts/api/internal/membership"
	"campuscharts/api/internal/modules"
	"campuscharts/api/internal/platform/database"
	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

type service struct {
	pool    *pgxpool.Pool
	guard   identity.Guard
	enabled modules.Set
	storage Store
}

// Register leaves account protection available while profile publication is paused.
func Register(r chi.Router, p *pgxpool.Pool, g identity.Guard, enabled modules.Set, storage Store) {
	s := service{p, g, enabled, storage}
	r.Delete("/v1/me", s.deletion(false))
	r.Post("/v1/me/restore", s.deletion(true))
	for role, flag := range map[string]string{"fan": modules.Fan, "artist": modules.Artist} {
		if enabled[flag] {
			path := "/v1/me/profiles/" + role
			r.Get(path, s.mine(role))
			r.Patch(path, s.edit(role, false))
		}
	}
	if enabled[modules.Artist] {
		if enabled[modules.Membership] {
			r.Post("/v1/me/profiles/artist", s.edit("artist", true))
		}
		r.Delete("/v1/me/profiles/artist", s.convert(false))
		r.Post("/v1/me/profiles/artist/reactivate", s.convert(true))
		r.Get("/v1/artists/{id}", s.public)
		r.Get("/@{name}", s.public)
		r.Post("/v1/artists/{id}/reports", s.report)
		r.Get("/v1/me/artist-verification", s.verification)
		r.Post("/v1/me/artist-verification", s.verification)
		r.Get("/v1/admin/artists", s.verificationQueue)
		r.Get("/v1/admin/artists/{id}", s.reviewState)
		r.Patch("/v1/admin/artists/{id}", s.moderate)
	}
	if enabled[modules.Media] {
		s.mediaRoutes(r)
	}
}

func (s service) mine(role string) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		s.guard(w, r, func(ctx context.Context, tx pgx.Tx, o identity.Owner) (int, any, error) {
			p, e := read(ctx, tx, role, o.ID, "", "")
			if e != nil {
				return 0, nil, e
			}
			if role == "fan" && p.artist != "" && p.inactive == nil {
				return 403, nil, nil
			}
			if role == "artist" && p.artist == "" {
				return 404, nil, nil
			}
			return 200, p.owner(role), nil
		})
	}
}

func (s service) public(w http.ResponseWriter, r *http.Request) {
	id := chi.URLParam(r, "id")
	var lookup string
	if id == "" {
		lookup = key(strings.TrimPrefix(r.URL.Path, "/@"))
	}
	var p profile
	e := database.InTx(r.Context(), s.pool, func(tx pgx.Tx) error {
		var err error
		p, err = read(r.Context(), tx, "artist", "", id, lookup)
		return err
	})
	if errors.Is(e, pgx.ErrNoRows) {
		httpapi.Error(w, r, 404)
		return
	}
	if e != nil {
		httpapi.Error(w, r, 503)
		return
	}
	if !p.settings.Indexing {
		w.Header().Set("X-Robots-Tag", "noindex")
	}
	// Temporary redirects expire with the reservation. A permanent redirect
	// could misroute browsers after another owner claims the released name.
	if lookup != "" && lookup != key(p.name) {
		w.Header().Set("Location", p.path())
		w.WriteHeader(307)
		return
	}
	// Revalidate legacy links during projection so old untrusted URLs cannot
	// bypass the current host policy or deployment switches.
	for provider, raw := range p.fields.Streaming {
		clean, ok := integrations.Profile(provider, raw)
		if !ok || !s.enabled[modules.ProfileLinks] || !s.enabled["integrations."+provider] {
			delete(p.fields.Streaming, provider)
		} else {
			p.fields.Streaming[provider] = clean
		}
	}
	httpapi.JSON(w, r, 200, p.public())
}

func (s service) convert(restore bool) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		s.guard(w, r, func(ctx context.Context, tx pgx.Tx, o identity.Owner) (int, any, error) {
			if !o.Fresh {
				return 403, nil, nil
			}
			p, e := read(ctx, tx, "artist", o.ID, "", "")
			if e != nil {
				return 0, nil, e
			}
			if p.artist == "" {
				return 404, nil, nil
			}
			if p.suspended {
				return 403, nil, nil
			}
			sql := "UPDATE profiles.artist SET inactive_since=now() WHERE id=$1 AND inactive_since IS NULL"
			kind := "ArtistDeactivated"
			if restore {
				if ok, e := membership.Active(ctx, tx, p.institution); e != nil || !ok {
					return 409, nil, e
				}
				sql = "UPDATE profiles.artist SET inactive_since=NULL WHERE id=$1 AND inactive_since<=now()-interval '720 hours'"
				kind = "ArtistReactivated"
			}
			tag, e := tx.Exec(ctx, sql, p.artist)
			if e != nil || tag.RowsAffected() == 0 {
				return 409, nil, e
			}
			if _, e = tx.Exec(ctx, "UPDATE profiles.owner SET version=version+1 WHERE account_id=$1", o.ID); e != nil {
				return 0, nil, e
			}
			return 204, nil, event(ctx, tx, p.artist, o.ID, kind)
		})
	}
}

func (s service) report(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Category string `json:"category"`
	}
	if !httpapi.ReadJSON(w, r, &in, 512) {
		return
	}
	s.guard(w, r, func(ctx context.Context, tx pgx.Tx, o identity.Owner) (int, any, error) {
		switch in.Category {
		case "name", "impersonation", "image", "membership":
		default:
			return 422, nil, nil
		}
		p, e := read(ctx, tx, "artist", "", chi.URLParam(r, "id"), "")
		if errors.Is(e, pgx.ErrNoRows) {
			return 404, nil, nil
		}
		if e != nil {
			return 0, nil, e
		}
		_, e = tx.Exec(ctx, "INSERT INTO profiles.report(artist_id,reporter,category) VALUES($1,$2,$3) ON CONFLICT DO NOTHING", p.artist, o.ID, in.Category)
		return 202, nil, e
	})
}

func (s service) moderate(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Action  string `json:"action"`
		Version int64  `json:"version"`
	}
	if !httpapi.ReadJSON(w, r, &in, 512) {
		return
	}
	s.guard(w, r, func(ctx context.Context, tx pgx.Tx, o identity.Owner) (int, any, error) {
		if !o.Staff || !o.Fresh {
			return 403, nil, nil
		}
		id := chi.URLParam(r, "id")
		var owner string
		e := tx.QueryRow(ctx, "SELECT account_id::text FROM profiles.artist WHERE id::text=$1", id).Scan(&owner)
		if errors.Is(e, pgx.ErrNoRows) {
			return 404, nil, nil
		}
		if e != nil {
			return 0, nil, e
		}
		if o.ID == owner {
			return 403, nil, nil
		}
		if in.Action == "suspend" && o.Confirm != nil {
			var current int64
			if e = tx.QueryRow(ctx, "SELECT version FROM profiles.owner WHERE account_id=$1 FOR UPDATE", owner).Scan(&current); e != nil || current != in.Version {
				return 409, nil, e
			}
			if ok, err := o.Confirm(strconv.FormatInt(current, 10), in.Action); err != nil || !ok {
				return 202, nil, err
			}
		}
		tag, e := tx.Exec(ctx, "UPDATE profiles.owner SET version=version+1 WHERE account_id=$1 AND version=$2", owner, in.Version)
		if e != nil || tag.RowsAffected() == 0 {
			return 409, nil, e
		}
		switch in.Action {
		case "suspend", "reinstate":
			_, e = tx.Exec(ctx, "UPDATE profiles.owner SET administrative_suspend=$2 WHERE account_id=$1", owner, in.Action == "suspend")
		case "verify", "unverify":
			_, e = tx.Exec(ctx, "UPDATE profiles.artist SET verified=$2,verification_requested_at=NULL,verification_declined_at=NULL WHERE account_id=$1", owner, in.Action == "verify")
		case "decline":
			result, err := tx.Exec(ctx, "UPDATE profiles.artist SET verification_requested_at=NULL,verification_declined_at=now() WHERE account_id=$1 AND verification_requested_at IS NOT NULL", owner)
			if err != nil {
				return 0, nil, err
			}
			if result.RowsAffected() != 1 {
				return 409, nil, nil
			}
		case "official", "unofficial":
			_, e = tx.Exec(ctx, "UPDATE profiles.artist SET official=$2 WHERE account_id=$1", owner, in.Action == "official")
		default:
			return 422, nil, nil
		}
		if e != nil {
			return 0, nil, e
		}
		return 204, nil, event(ctx, tx, id, o.ID, in.Action)
	})
}

// Staff need the current edit version even when suspension hides the public
// page. Return only decision state, without exposing private profile fields.
func (s service) reviewState(w http.ResponseWriter, r *http.Request) {
	s.guard(w, r, func(ctx context.Context, tx pgx.Tx, o identity.Owner) (int, any, error) {
		if !o.Staff || !o.Fresh {
			return 403, nil, nil
		}
		var state object
		err := tx.QueryRow(ctx, `SELECT jsonb_build_object('version',p.version,'suspended',p.suspended,
 'artist_verified',a.verified,'official_institution',a.official)
 FROM profiles.owner p JOIN profiles.artist a USING(account_id) WHERE a.id::text=$1`, chi.URLParam(r, "id")).Scan(&state)
		if errors.Is(err, pgx.ErrNoRows) {
			return 404, nil, nil
		}
		return 200, state, err
	})
}
