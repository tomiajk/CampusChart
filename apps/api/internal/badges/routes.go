package badges

import (
	"context"
	_ "embed"
	"encoding/json"
	"errors"
	"net/http"
	"regexp"
	"strconv"
	"strings"
	"unicode/utf8"

	"campuscharts/api/internal/httpapi"
	"campuscharts/api/internal/identity"
	"campuscharts/api/internal/modules"
	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

//go:embed collection.sql
var collectionSQL string
var uuid = regexp.MustCompile("^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$")

// Register mounts owner reads and staff decisions independently of processing.
func Register(r chi.Router, db *pgxpool.Pool, guard identity.Guard, flags modules.Set) {
	if flags[modules.Collections] {
		for _, kind := range []string{"artist", "song"} {
			r.Get("/v1/"+kind+"s/{id}/badges", func(w http.ResponseWriter, r *http.Request) {
				id := chi.URLParam(r, "id")
				if !uuid.MatchString(id) {
					httpapi.Error(w, r, 404)
					return
				}
				code, body, err := collection(r.Context(), db, r, kind, id)
				if err != nil {
					httpapi.Error(w, r, 503)
				} else if code != 200 {
					httpapi.Error(w, r, code)
				} else {
					httpapi.JSON(w, r, 200, body)
				}
			})
		}
		r.Get("/v1/me/badges", func(w http.ResponseWriter, r *http.Request) {
			guard(w, r, func(ctx context.Context, tx pgx.Tx, u identity.Owner) (int, any, error) {
				return collection(ctx, tx, r, "owner", u.ID)
			})
		})
		r.Get("/v1/me/badges/progress", func(w http.ResponseWriter, r *http.Request) {
			guard(w, r, func(ctx context.Context, tx pgx.Tx, u identity.Owner) (int, any, error) {
				var data json.RawMessage
				err := tx.QueryRow(ctx, `SELECT jsonb_build_object('items',coalesce(jsonb_agg(jsonb_build_object(
 'code',code,'count',current_count,'threshold',threshold) ORDER BY code),'[]')) FROM badges.progress WHERE account=$1`, u.ID).Scan(&data)
				return 200, data, err
			})
		})
		r.Put("/v1/me/badges/pins/{slot}", func(w http.ResponseWriter, r *http.Request) {
			var body struct {
				ID *string `json:"award_id"`
			}
			if !httpapi.ReadJSON(w, r, &body, 256) {
				return
			}
			guard(w, r, func(ctx context.Context, tx pgx.Tx, u identity.Owner) (int, any, error) {
				slot, err := strconv.Atoi(chi.URLParam(r, "slot"))
				if err != nil || slot < 1 || slot > 3 {
					return 422, nil, nil
				}
				if body.ID == nil {
					return 422, nil, nil
				}
				if *body.ID == "" {
					_, err = tx.Exec(ctx, `DELETE FROM badges.pin WHERE slot=$1 AND artist IN(SELECT id FROM profiles.artist WHERE account_id=$2)`, slot, u.ID)
					return 204, nil, err
				}
				id, err := strconv.ParseInt(*body.ID, 10, 64)
				if err != nil || id <= 0 {
					return 422, nil, nil
				}
				// The row lock prevents a concurrent revocation leaving a stale pin.
				tag, err := tx.Exec(ctx, `INSERT INTO badges.pin(artist,slot,award)
 SELECT a.subject_id,$1,a.id FROM badges.award a JOIN music.artist ar ON ar.id=a.subject_id
 WHERE a.subject='artist' AND ar.account_id=$2 AND a.id=$3 AND a.revoked_at IS NULL FOR UPDATE OF a
 ON CONFLICT(artist,slot) DO UPDATE SET award=excluded.award`, slot, u.ID, id)
				if err == nil && tag.RowsAffected() == 0 {
					return 404, nil, nil
				}
				return 204, nil, err
			})
		})
	}
	if flags[modules.AwardReview] {
		for _, action := range []string{"revoke", "reconsider"} {
			r.Post("/v1/staff/awards/{id}/"+action, func(w http.ResponseWriter, r *http.Request) {
				var body struct {
					Reason string `json:"reason"`
				}
				if !httpapi.ReadJSON(w, r, &body, 4096) {
					return
				}
				guard(w, r, func(ctx context.Context, tx pgx.Tx, u identity.Owner) (int, any, error) {
					return review(ctx, tx, u, action, chi.URLParam(r, "id"), strings.TrimSpace(body.Reason))
				})
			})
		}
	}
}

// A pool and an authenticated transaction both satisfy this read-only contract.
type reader interface {
	QueryRow(context.Context, string, ...any) pgx.Row
}

func collection(ctx context.Context, db reader, r *http.Request, kind, id string) (int, any, error) {
	q := r.URL.Query()
	cadence, scope := q.Get("cadence"), q.Get("institution")
	offset, year := 0, 0
	var err error
	if q.Has("offset") {
		offset, err = strconv.Atoi(q.Get("offset"))
		if err != nil || offset < 0 {
			return 422, nil, nil
		}
	}
	if q.Has("year") {
		year, err = strconv.Atoi(q.Get("year"))
		if err != nil || year < 1 || year > 9999 {
			return 422, nil, nil
		}
	}
	if scope != "" && scope != "national" && !uuid.MatchString(scope) {
		return 422, nil, nil
	}
	switch cadence {
	case "", "weekly", "monthly", "yearly", "lifetime":
	default:
		return 422, nil, nil
	}
	var data json.RawMessage
	err = db.QueryRow(ctx, collectionSQL, id, kind, offset, cadence, scope, year).Scan(&data)
	if errors.Is(err, pgx.ErrNoRows) {
		return 404, nil, nil
	}
	return 200, data, err
}

func review(ctx context.Context, tx pgx.Tx, u identity.Owner, action, key, reason string) (int, any, error) {
	if !u.Staff || !u.Fresh {
		return 403, nil, nil
	}
	id, err := strconv.ParseInt(key, 10, 64)
	if err != nil || id <= 0 || reason == "" || utf8.RuneCountInString(reason) > 500 || strings.ContainsRune(reason, 0) {
		return 422, nil, nil
	}
	var conflict, revoked, manual, same, legacy bool
	err = tx.QueryRow(ctx, `SELECT a.subject_id=$2 OR EXISTS(SELECT FROM profiles.owner WHERE account_id=$2 AND suspended)
 OR EXISTS(SELECT FROM profiles.artist p WHERE p.account_id=$2 AND
 (p.id=a.subject_id OR EXISTS(SELECT FROM music.credit c WHERE c.artist=p.id AND c.song=a.subject_id))),
 revoked_at IS NOT NULL,manual,coalesce(reviewer=$2,false),source='legacy'
 FROM badges.award a WHERE id=$1 FOR UPDATE`, id, u.ID).Scan(&conflict, &revoked, &manual, &same, &legacy)
	if errors.Is(err, pgx.ErrNoRows) {
		return 404, nil, nil
	}
	if err != nil {
		return 0, nil, err
	}
	if conflict || action == "reconsider" && same {
		return 403, nil, nil
	}
	if action == "revoke" && revoked || action == "reconsider" && (!manual || legacy) {
		return 409, nil, nil
	}
	if action == "revoke" && u.Confirm != nil {
		// The award lock prevents a restoration or reassignment between preview
		// validation and revocation. PostgreSQL xmin changes on every row update.
		var revision string
		if err = tx.QueryRow(ctx, "SELECT xmin::text FROM badges.award WHERE id=$1", id).Scan(&revision); err != nil {
			return 0, nil, err
		}
		if ok, e := u.Confirm(revision, reason); e != nil || !ok {
			return 202, nil, e
		}
	}
	_, err = tx.Exec(ctx, "INSERT INTO badges.review(award,reviewer,action,reason) VALUES($1,$2,$3,$4)", id, u.ID, action, reason)
	if err != nil {
		return 0, nil, err
	}
	if action == "revoke" {
		_, err = tx.Exec(ctx, "UPDATE badges.award SET manual=true,reviewer=$2,revoked_at=now(),reason=$3 WHERE id=$1", id, u.ID, reason)
		return 204, nil, err
	}
	// Only the worker may restore after validating the current evidence.
	_, err = tx.Exec(ctx, "UPDATE badges.award SET manual=false,reviewer=$2 WHERE id=$1", id, u.ID)
	return 204, nil, err
}
