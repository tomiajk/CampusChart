package analytics

import (
	"campuscharts/api/internal/httpapi"
	"campuscharts/api/internal/identity"
	"campuscharts/api/internal/modules"
	"context"
	"encoding/json"
	"errors"
	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"net/http"
	"time"
)

type selection struct {
	Period string `json:"period"`
	Song   string `json:"song_id"`
}

// Register exposes only authenticated capabilities. Provider reads use a
// separate handler path and never enter the report or its export.
func Register(router chi.Router, guard identity.Guard, flags modules.Set) {
	for _, route := range []struct{ method, path, flag, op string }{
		{"GET", "analytics", modules.Reports, "overview"},
		{"GET", "songs/{id}/analytics", modules.SongReports, "song"},
		{"GET", "songs/{id}/provider-stats", modules.ProviderReports, "providers"},
		{"POST", "analytics/exports", modules.ExportReports, "create"},
		{"GET", "analytics/exports/{job}", modules.ExportReports, "status"},
		{"GET", "analytics/exports/{job}/download", modules.ExportReports, "download"},
	} {
		if !flags[route.flag] {
			continue
		}
		router.MethodFunc(route.method, "/v1/me/"+route.path, func(w http.ResponseWriter, req *http.Request) {
			s := selection{Period: req.URL.Query().Get("period"), Song: chi.URLParam(req, "id")}
			if route.op == "create" {
				s = selection{}
				if !httpapi.ReadJSON(w, req, &s, 1024) {
					return
				}
			}
			guard(w, req, func(ctx context.Context, tx pgx.Tx, u identity.Owner) (int, any, error) {
				code, v, err := s.run(ctx, tx, flags, u.ID, route.op, chi.URLParam(req, "job"))
				if errors.Is(err, pgx.ErrNoRows) {
					return 404, nil, nil
				}
				return code, v, err
			})
		})
	}
}

func (s selection) run(ctx context.Context, tx pgx.Tx, flags modules.Set, account, op, job string) (int, any, error) {
	var artist string
	err := tx.QueryRow(ctx, "SELECT id::text FROM music.artist WHERE account_id=$1", account).Scan(&artist)
	if err != nil {
		return 0, nil, err
	}
	now := time.Now()
	var expiry time.Time
	if job != "" {
		var anchor string
		err = tx.QueryRow(ctx, `SELECT coalesce(song::text,''),period,anchor::text,created_at+interval '24 hours'
 FROM analytics.export WHERE id::text=$1 AND account=$2 AND NOT cancelled AND created_at>now()-interval '24 hours' FOR UPDATE`, job, account).Scan(&s.Song, &s.Period, &anchor, &expiry)
		if err != nil {
			return 0, nil, err
		}
		now, err = time.Parse(time.DateOnly, anchor)
		if err != nil {
			return 0, nil, err
		}
	}
	if s.Period == "" {
		s.Period = "28d"
	}
	if s.Period != "7d" && s.Period != "28d" && s.Period != "12w" {
		return 422, nil, nil
	}
	r := report{artist: artist, song: s.Song, flags: flags}
	if s.Song != "" {
		err = tx.QueryRow(ctx, `SELECT ((min(p.published_at) AT TIME ZONE 'Africa/Lagos')::date+1)::text
 FROM analytics.access a JOIN music.submission p ON p.song=a.song
 WHERE a.account_id=$1 AND a.song::text=$2 AND p.published_at IS NOT NULL GROUP BY a.song`, account, s.Song).Scan(&r.first)
		if err != nil {
			return 0, nil, err
		}
	}
	if op == "providers" {
		if !flags[modules.Analytics] || !flags[modules.YouTube] {
			return 404, nil, nil
		}
		var observations json.RawMessage
		err = tx.QueryRow(ctx, `SELECT coalesce(jsonb_agg(jsonb_build_object('provider',l.provider,'recording_id',l.recording,
 'status',CASE WHEN j.status='current' AND j.due<now() THEN 'stale' ELSE j.status END,
 'observed_at',j.succeeded_at,'views',j.views,'likes',j.likes,'comments',j.comments,
 'likes_reason',CASE WHEN j.likes IS NULL THEN CASE WHEN j.status='current' THEN 'hidden' ELSE j.status END END)),'[]')
 FROM integrations.sync j JOIN integrations.connection c ON c.id=j.connection JOIN integrations.claim l ON l.id=j.claim
 WHERE l.song::text=$1 AND c.artist=$2 AND l.provider='youtube' AND l.state='confirmed'`, s.Song, artist).Scan(&observations)
		return 200, object{"observations": observations}, err
	}
	if s.Song == "" && !flags[modules.Reports] || s.Song != "" && !flags[modules.SongReports] {
		return 404, nil, nil
	}
	status := func() object { return object{"id": job, "status": "ready", "expires_at": expiry} }
	if op == "status" {
		return 200, status(), nil
	}
	w := window(now, s.Period)
	result, err := r.build(ctx, tx, w, s.Period)
	if err != nil {
		return 0, nil, err
	}
	if op == "overview" || op == "song" {
		return 200, result, nil
	}
	if !available(result) {
		return 409, nil, nil
	}
	if op == "create" {
		// The identity guard holds the account lock, serializing concurrent
		// quota checks even when requests arrive through different replicas.
		err = tx.QueryRow(ctx, `INSERT INTO analytics.export(account,song,period,anchor)
 SELECT $1,nullif($2,'')::uuid,$3,$4::text::date WHERE
 (SELECT count(*) FROM analytics.export WHERE account=$1 AND created_at>now()-interval '1 hour')<10
 RETURNING id::text,created_at+interval '24 hours'`, account, s.Song, s.Period, date(w.end)).Scan(&job, &expiry)
		if errors.Is(err, pgx.ErrNoRows) {
			return 429, nil, nil
		}
		return 201, status(), err
	}
	data, err := csvReport(result)
	if err != nil {
		return 0, nil, err
	}
	_, err = tx.Exec(ctx, "UPDATE analytics.export SET downloads=downloads+1 WHERE id::text=$1", job)
	return 200, http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "text/csv; charset=utf-8")
		w.Header().Set("Content-Disposition", `attachment; filename="analytics.csv"`)
		_, _ = w.Write(data)
	}), err
}
