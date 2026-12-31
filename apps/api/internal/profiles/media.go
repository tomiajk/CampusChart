package profiles

import (
	"bytes"
	"context"
	"errors"
	"image"
	"image/jpeg"
	_ "image/png"
	"io"
	"net/http"

	"campuscharts/api/internal/httpapi"
	"campuscharts/api/internal/identity"
	"campuscharts/api/internal/modules"
	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"golang.org/x/image/draw"
	_ "golang.org/x/image/webp"
)

// Store lets tests exercise the full publication lifecycle without live R2.
type Store interface {
	Object(context.Context, string, string, []byte) ([]byte, error)
}

// Check decoded dimensions before allocating pixel buffers. Re-encoding a
// fresh canvas drops EXIF, GPS coordinates and any trailing file contents.
func derivative(raw []byte, cover bool) ([]byte, error) {
	cfg, format, e := image.DecodeConfig(bytes.NewReader(raw))
	if e != nil || format != "jpeg" && format != "png" && format != "webp" || cfg.Width < 1 || cfg.Height < 1 || cfg.Width > 8192 || cfg.Height > 8192 || cfg.Width*cfg.Height > 16000000 {
		return nil, errors.New("invalid image")
	}
	src, _, e := image.Decode(bytes.NewReader(raw))
	if e != nil {
		return nil, e
	}
	ratio, size := 1, 512
	if cover {
		ratio, size = 3, 400
	}
	height := min(cfg.Height, cfg.Width/ratio)
	if height == 0 {
		return nil, errors.New("image too narrow")
	}
	width := height * ratio
	x, y := (cfg.Width-width)/2, (cfg.Height-height)/2
	size = min(size, height)
	dst := image.NewRGBA(image.Rect(0, 0, size*ratio, size))
	draw.CatmullRom.Scale(dst, dst.Bounds(), src, image.Rect(x, y, x+width, y+height), draw.Src, nil)
	var b bytes.Buffer
	e = jpeg.Encode(&b, dst, &jpeg.Options{Quality: 84})
	return b.Bytes(), e
}

func (s service) mediaRoutes(r chi.Router) {
	r.Post("/v1/me/media", httpapi.Limit(2, http.HandlerFunc(s.upload)))
	r.Get("/v1/me/media", s.drafts(false))
	r.Get("/v1/admin/media", s.drafts(true))
	r.Get("/v1/me/media/{id}", s.preview)
	r.Get("/v1/admin/media/{id}", s.preview)
	r.Delete("/v1/me/media/{id}", s.review(false))
	r.Post("/v1/admin/media/{id}/approve", s.review(true))
	if s.enabled[modules.Artist] {
		r.Get("/v1/media/{id}", s.published)
	}
}

// Drafts are private until an owner attaches an approved public image.
// Moderators only see other accounts' pending artist photos and covers.
func (s service) drafts(review bool) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		s.guard(w, r, func(ctx context.Context, tx pgx.Tx, o identity.Owner) (int, any, error) {
			if review && (!o.Staff || !o.Fresh) {
				return 403, nil, nil
			}
			cursor := r.URL.Query().Get("cursor")
			if len(cursor) > 64 {
				return 422, nil, nil
			}
			rows, err := tx.Query(ctx, `SELECT id::text,kind,state FROM profiles.media
 WHERE uploaded_at IS NOT NULL AND state IN ('pending','approved') AND id::text>$1
 AND CASE WHEN $2 THEN account_id<>$3 AND kind!='fan' AND state='pending' ELSE account_id=$3 END
 ORDER BY id LIMIT 26`, cursor, review, o.ID)
			if err != nil {
				return 0, nil, err
			}
			type draft struct {
				ID    string `json:"id"`
				Kind  string `json:"kind"`
				State string `json:"state"`
			}
			items, err := pgx.CollectRows(rows, pgx.RowToStructByPos[draft])
			if err != nil {
				return 0, nil, err
			}
			next := ""
			if len(items) > 25 {
				next = items[24].ID
				items = items[:25]
			}
			return 200, object{"items": items, "next_cursor": next}, nil
		})
	}
}

func (s service) upload(w http.ResponseWriter, r *http.Request) {
	kind := r.URL.Query().Get("kind")
	if kind != "fan" && kind != "artist" && kind != "cover" {
		httpapi.Error(w, r, 422)
		return
	}
	if kind == "fan" && !s.enabled[modules.Fan] || kind != "fan" && !s.enabled[modules.Artist] {
		httpapi.Error(w, r, 404)
		return
	}
	s.guard(w, r, func(ctx context.Context, tx pgx.Tx, o identity.Owner) (int, any, error) {
		var id string
		e := tx.QueryRow(ctx, `INSERT INTO profiles.media(account_id,kind,state)
 SELECT $1::uuid,$2,'pending' WHERE (SELECT count(*) FROM profiles.media WHERE account_id=$1 AND created_at>now()-interval '1 hour')<20
 RETURNING id::text`, o.ID, kind).Scan(&id)
		if errors.Is(e, pgx.ErrNoRows) {
			return 429, nil, nil
		}
		if e != nil {
			return 0, nil, e
		}
		// Commit the pending ID before storage I/O. A crash leaves a collectible
		// draft rather than an orphan object or a partially replaced photograph.
		return 201, http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			limit := int64(5 << 20)
			if kind == "cover" {
				limit *= 2
			}
			raw, e := io.ReadAll(http.MaxBytesReader(w, r.Body, limit))
			if e != nil {
				httpapi.Error(w, r, 413)
				return
			}
			data, e := derivative(raw, kind == "cover")
			if e != nil {
				httpapi.Error(w, r, 422)
				return
			}
			if _, e = s.storage.Object(ctx, "PUT", id, data); e != nil {
				httpapi.Error(w, r, 503)
				return
			}
			tag, err := s.pool.Exec(ctx, "UPDATE profiles.media SET uploaded_at=now() WHERE id=$1 AND state='pending'", id)
			if err != nil || tag.RowsAffected() != 1 {
				httpapi.Error(w, r, 503)
				return
			}
			httpapi.JSON(w, r, 201, object{"id": id})
		}), nil
	})
}

func (s service) image(w http.ResponseWriter, r *http.Request, id string) {
	data, e := s.storage.Object(r.Context(), "GET", id, nil)
	if e != nil {
		httpapi.Error(w, r, 503)
		return
	}
	w.Header().Set("Content-Type", "image/jpeg")
	_, _ = w.Write(data)
}

func (s service) preview(w http.ResponseWriter, r *http.Request) {
	s.guard(w, r, func(ctx context.Context, tx pgx.Tx, o identity.Owner) (int, any, error) {
		var id string
		err := tx.QueryRow(ctx, `SELECT id::text FROM profiles.media WHERE id::text=$1 AND uploaded_at IS NOT NULL AND state!='discard'
 AND (account_id=$2 OR $3 AND kind!='fan' AND state='pending')`, chi.URLParam(r, "id"), o.ID, o.Staff && o.Fresh).Scan(&id)
		if errors.Is(err, pgx.ErrNoRows) {
			return 404, nil, nil
		}
		return 200, http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { s.image(w, r, id) }), err
	})
}

func (s service) published(w http.ResponseWriter, r *http.Request) {
	var id string
	err := s.pool.QueryRow(r.Context(), `SELECT m.id::text FROM profiles.media m JOIN profiles.owner o USING(account_id)
 JOIN profiles.artist a USING(account_id) WHERE m.id::text=$1 AND m.kind!='fan' AND m.state='active'
 AND a.inactive_since IS NULL AND NOT o.suspended AND NOT EXISTS(SELECT FROM identity.deletion WHERE account_id=m.account_id)`, chi.URLParam(r, "id")).Scan(&id)
	if errors.Is(err, pgx.ErrNoRows) {
		httpapi.Error(w, r, 404)
		return
	}
	if err != nil {
		httpapi.Error(w, r, 503)
		return
	}
	s.image(w, r, id)
}

func (s service) review(approve bool) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		s.guard(w, r, func(ctx context.Context, tx pgx.Tx, o identity.Owner) (int, any, error) {
			id := chi.URLParam(r, "id")
			if approve && (!o.Staff || !o.Fresh) {
				return 403, nil, nil
			}
			query := "UPDATE profiles.media SET state='discard' WHERE id::text=$1 AND account_id=$2 AND state IN ('pending','approved')"
			if approve {
				query = "UPDATE profiles.media SET state='approved' WHERE id::text=$1 AND account_id<>$2 AND uploaded_at IS NOT NULL AND state='pending' AND kind!='fan'"
			}
			tag, e := tx.Exec(ctx, query, id, o.ID)
			if e != nil || tag.RowsAffected() == 0 {
				return 404, nil, e
			}
			if approve {
				return 204, nil, event(ctx, tx, id, o.ID, "MediaApproved")
			}
			return 204, nil, nil
		})
	}
}

func attach(ctx context.Context, tx pgx.Tx, account, kind, id string) (int, error) {
	if _, e := tx.Exec(ctx, "UPDATE profiles.media SET state='discard' WHERE account_id=$1 AND kind=$2 AND state='active' AND id::text<>$3", account, kind, id); e != nil {
		return 0, e
	}
	if id == "" {
		return 0, nil
	}
	tag, e := tx.Exec(ctx, `UPDATE profiles.media SET state='active' WHERE account_id=$1 AND kind=$2 AND id::text=$3
 AND uploaded_at IS NOT NULL AND (state IN ('approved','active') OR (kind='fan' AND state='pending'))`, account, kind, id)
	if e != nil || tag.RowsAffected() == 0 {
		return 422, e
	}
	return 0, nil
}

// CleanMedia claims discarded or abandoned objects before deleting them.
// A concurrent attachment either wins the row lock or must reject the draft.
func CleanMedia(ctx context.Context, p *pgxpool.Pool, storage Store) error {
	rows, e := p.Query(ctx, `UPDATE profiles.media SET state='discard' WHERE id IN
 (SELECT id FROM profiles.media WHERE state='discard' OR state IN ('pending','approved') AND created_at<now()-interval '24 hours'
 ORDER BY created_at LIMIT 25 FOR UPDATE SKIP LOCKED) RETURNING id::text`)
	if e != nil {
		return e
	}
	ids, e := pgx.CollectRows(rows, pgx.RowTo[string])
	if e != nil {
		return e
	}
	for _, id := range ids {
		if _, e = storage.Object(ctx, "DELETE", id, nil); e != nil {
			return e
		}
		if _, e = p.Exec(ctx, "DELETE FROM profiles.media WHERE id=$1 AND state='discard'", id); e != nil {
			return e
		}
	}
	_, e = p.Exec(ctx, "UPDATE profiles.cleanup c SET media_completed_at=now() WHERE media_completed_at IS NULL AND NOT EXISTS(SELECT FROM profiles.media WHERE account_id=c.account_id)")
	return e
}
