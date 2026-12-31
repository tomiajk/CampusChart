package charts

import (
	"net/http"
	"strconv"

	"campuscharts/api/internal/httpapi"
	"campuscharts/api/internal/modules"
	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

// Public reads use a single statement per request. Current-only deployments
// may resolve the latest edition but cannot retrieve an old ID directly.
func registerReads(r chi.Router, db *pgxpool.Pool, flags modules.Set) {
	current, archive := flags[modules.ChartCurrent], flags[modules.ChartHistory]
	if !current && !archive {
		return
	}
	list := func(w http.ResponseWriter, r *http.Request) {
		id := chi.URLParam(r, "id")
		if id != "" && !uuid.MatchString(id) {
			httpapi.Error(w, r, 404)
			return
		}
		offset := 0
		var err error
		if r.URL.Query().Has("offset") {
			offset, err = strconv.Atoi(r.URL.Query().Get("offset"))
		}
		if err != nil || offset < 0 {
			httpapi.Error(w, r, 422)
			return
		}
		var items []object
		err = db.QueryRow(r.Context(), `SELECT coalesce(jsonb_agg(t),'[]') FROM (
 SELECT o.*,s.kind,s.institution,s.cadence,
 NOT EXISTS(SELECT FROM charts.edition newer WHERE newer.series=o.series AND newer.starts_at>o.starts_at)
 AND clock_timestamp()>=CASE s.cadence
 WHEN 'weekly' THEN o.ends_at+interval '180 hours'
 WHEN 'monthly' THEN ((o.ends_at AT TIME ZONE 'Africa/Lagos')+interval '1 month 36 hours') AT TIME ZONE 'Africa/Lagos'
 ELSE ((o.ends_at AT TIME ZONE 'Africa/Lagos')+interval '1 year 108 hours') AT TIME ZONE 'Africa/Lagos' END AS delayed
 FROM charts.official o JOIN charts.series s ON s.id=o.series
 WHERE CASE WHEN $1::text='' THEN NOT EXISTS(SELECT FROM charts.edition x WHERE x.series=o.series AND x.starts_at>o.starts_at)
 ELSE o.series=nullif($1,'')::uuid END
 ORDER BY o.starts_at DESC,o.series LIMIT 50 OFFSET $2) t`, id, offset).Scan(&items)
		if err != nil {
			httpapi.Error(w, r, 503)
			return
		}
		w.Header().Set("Cache-Control", "public, no-cache, must-revalidate")
		httpapi.JSON(w, r, 200, object{"items": items})
	}
	if current {
		r.Get("/v1/charts", list)
	}
	if archive {
		r.Get("/v1/charts/{id}/editions", list)
	}
	r.Get("/v1/editions/{id}", func(w http.ResponseWriter, r *http.Request) {
		id := chi.URLParam(r, "id")
		if !uuid.MatchString(id) {
			httpapi.Error(w, r, 404)
			return
		}
		rows, err := db.Query(r.Context(), `SELECT to_jsonb(o),jsonb_agg(jsonb_build_object(
 'id',p.subject,'units',p.units,'institutions',p.institutions,'position',p.position,
 'erased',a.id IS NULL) ORDER BY p.position),s.kind,s.cadence,coalesce(s.institution::text,'')
 FROM charts.edition target JOIN charts.official o ON o.series=target.series AND o.starts_at<=target.starts_at
 JOIN charts.series s ON s.id=o.series JOIN charts.placement p ON p.revision=o.revision
 LEFT JOIN music.song m ON s.kind='song' AND m.id=p.subject
 LEFT JOIN profiles.artist a ON a.id=CASE WHEN s.kind='artist' THEN p.subject ELSE m.artist END
 WHERE target.id=$1 AND ($2 OR NOT EXISTS(SELECT FROM charts.edition x WHERE x.series=target.series AND x.starts_at>target.starts_at))
 GROUP BY o,s.kind,s.cadence,s.institution ORDER BY min(o.starts_at)`, id, archive)
		if err != nil {
			httpapi.Error(w, r, 503)
			return
		}
		defer rows.Close()
		var all []edition
		var kind, cadence, institution string
		for rows.Next() {
			var e edition
			if err = rows.Scan(&e, &e.Rows, &kind, &cadence, &institution); err != nil {
				httpapi.Error(w, r, 503)
				return
			}
			all = append(all, e)
		}
		if rows.Err() != nil {
			httpapi.Error(w, r, 503)
			return
		}
		if len(all) == 0 {
			httpapi.Error(w, r, 404)
			return
		}
		entries, out := history(all)
		w.Header().Set("Cache-Control", "public, no-cache, must-revalidate")
		httpapi.JSON(w, r, 200, object{"edition": all[len(all)-1], "kind": kind, "cadence": cadence, "institution": nullable(institution), "units_per_point": 60, "entries": entries, "out": out})
	})
}
