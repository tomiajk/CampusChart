package music

import (
	"bytes"
	"context"
	"errors"
	"image"
	"image/jpeg"
	_ "image/png"
	"io"
	"net/http"
	"slices"
	"strconv"

	"campuscharts/api/internal/httpapi"
	"campuscharts/api/internal/identity"
	"campuscharts/api/internal/platform/database"
	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"golang.org/x/image/draw"
	_ "golang.org/x/image/webp"
)

// Objects keeps signing credentials out of the catalogue and allows offline tests.
type Objects interface {
	MusicObject(context.Context, string, string, []byte) ([]byte, error)
}

var sizes = []string{"64", "128", "256", "512", "1024"}

func decode(raw []byte) (image.Image, error) {
	cfg, f, err := image.DecodeConfig(bytes.NewReader(raw))
	// Bound decoded memory independently of the compressed upload limit.
	if err != nil || cfg.Width != cfg.Height || cfg.Width < 1000 || cfg.Width > 4096 ||
		(f != "jpeg" && f != "png" && f != "webp") || f == "png" && bytes.Contains(raw, []byte("acTL")) || f == "webp" && bytes.Contains(raw, []byte("ANIM")) {
		return nil, invalid
	}
	src, _, err := image.Decode(bytes.NewReader(raw))
	return src, err
}

func (s service) upload(w http.ResponseWriter, r *http.Request) {
	s.guard(w, r, func(ctx context.Context, tx pgx.Tx, u identity.Owner) (int, any, error) {
		var id string
		err := tx.QueryRow(ctx, `INSERT INTO music.artwork(artist) SELECT id FROM music.artist a WHERE account_id=$1 AND
 (SELECT count(*) FROM music.artwork WHERE artist=a.id AND created_at>now()-interval '1 day')<100 RETURNING id::text`, u.ID).Scan(&id)
		if errors.Is(err, pgx.ErrNoRows) {
			return 403, nil, nil
		}
		if err != nil {
			return 0, nil, err
		}
		// Commit the reservation first. Never hold the account lock during image
		// decoding or network IO. A partial upload stays private and reclaimable.
		return 201, http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			raw, err := io.ReadAll(http.MaxBytesReader(w, r.Body, 10<<20))
			if err != nil {
				httpapi.Error(w, r, 413)
				return
			}
			src, err := decode(raw)
			if err != nil {
				httpapi.Error(w, r, 422)
				return
			}
			if err = s.write(ctx, id, src, raw); err != nil {
				httpapi.Error(w, r, 503)
				return
			}
			httpapi.JSON(w, r, 201, result{"id": id})
		}), nil
	})
}
func (s service) write(ctx context.Context, id string, src image.Image, raw []byte) error {
	if _, err := s.store.MusicObject(ctx, "PUT", id+"/original", raw); err != nil {
		return err
	}
	for _, size := range sizes {
		n, _ := strconv.Atoi(size)
		dst := image.NewRGBA(image.Rect(0, 0, n, n))
		draw.CatmullRom.Scale(dst, dst.Bounds(), src, src.Bounds(), draw.Src, nil)
		var buf bytes.Buffer
		if err := jpeg.Encode(&buf, dst, &jpeg.Options{Quality: 88}); err != nil {
			return err
		}
		if _, err := s.store.MusicObject(ctx, "PUT", id+"/"+size+".jpg", buf.Bytes()); err != nil {
			return err
		}
	}
	_, err := s.db.Exec(ctx, "UPDATE music.artwork SET ready=true WHERE id=$1", id)
	return err
}

func (s service) publicArt(w http.ResponseWriter, r *http.Request) {
	id := chi.URLParam(r, "id")
	if !uuid.MatchString(id) {
		httpapi.Error(w, r, 404)
		return
	}
	var art string
	err := s.db.QueryRow(r.Context(), "SELECT artwork::text FROM music.catalogue WHERE id=$1 AND artwork IS NOT NULL", id).Scan(&art)
	if errors.Is(err, pgx.ErrNoRows) {
		httpapi.Error(w, r, 404)
		return
	}
	if err != nil {
		httpapi.Error(w, r, 503)
		return
	}
	s.image(art)(w, r)
}
func (s service) image(id string) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		size := r.URL.Query().Get("size")
		if size == "" {
			size = "512"
		}
		if !slices.Contains(sizes, size) {
			httpapi.Error(w, r, 400)
			return
		}
		data, err := s.store.MusicObject(r.Context(), "GET", id+"/"+size+".jpg", nil)
		if err != nil || len(data) == 0 {
			httpapi.Error(w, r, 503)
			return
		}
		w.Header().Set("Content-Type", "image/jpeg")
		_, _ = w.Write(data)
	}
}

// CleanArtwork first makes abandoned objects unattachable. Deleting a missing
// object succeeds, so interrupted multi-object cleanups can safely start over.
func CleanArtwork(ctx context.Context, db *pgxpool.Pool, store Objects) error {
	var ids []string
	err := database.InTx(ctx, db, func(tx pgx.Tx) error {
		// A fresh statement after locking sees any attachment committed during
		// the scan. A concurrent save takes FOR SHARE and rechecks ready.
		rows, e := tx.Query(ctx, `SELECT id::text FROM music.artwork a WHERE created_at<now()-interval '24 hours'
 AND NOT EXISTS(SELECT FROM music.revision WHERE artwork=a.id) LIMIT 10 FOR UPDATE SKIP LOCKED`)
		if e != nil {
			return e
		}
		candidates, e := pgx.CollectRows(rows, pgx.RowTo[string])
		if e != nil {
			return e
		}
		for _, id := range candidates {
			tag, e := tx.Exec(ctx, "UPDATE music.artwork SET ready=false WHERE id=$1 AND NOT EXISTS(SELECT FROM music.revision WHERE artwork=$1)", id)
			if e != nil {
				return e
			}
			if tag.RowsAffected() == 1 {
				ids = append(ids, id)
			}
		}
		return nil
	})
	if err != nil {
		return err
	}
	for _, id := range ids {
		for _, key := range []string{"original", "64.jpg", "128.jpg", "256.jpg", "512.jpg", "1024.jpg"} {
			if _, err = store.MusicObject(ctx, "DELETE", id+"/"+key, nil); err != nil {
				return err
			}
		}
		if _, err = db.Exec(ctx, "DELETE FROM music.artwork WHERE id=$1", id); err != nil {
			return err
		}
	}
	return nil
}
