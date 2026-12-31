package analytics

import (
	"campuscharts/api/internal/modules"
	"context"
	"encoding/json"
	"github.com/jackc/pgx/v5"
	"sort"
	"time"
)

// Read the relationship ledger through the closing boundary, including old
// acquisitions for opening balances. Only daily traffic needs a lower bound.
// Replaying committed rows makes late delivery and fraud decisions visible
// without advancing a second, potentially inconsistent scoring watermark.
const factsSQL = `WITH scope AS (
 SELECT 'artist' kind,$1::text target WHERE $2=''
 UNION ALL SELECT 'song',song::text FROM analytics.access
 WHERE artist::text=$1 AND ($2='' OR song::text=$2)
), facts AS (
 SELECT (e.occurred_at AT TIME ZONE 'Africa/Lagos')::date d,e.actor,e.target,e.action,'' provider,'' surface,
 CASE WHEN a.event IS NULL THEN 'missing' ELSE coalesce(a.institution::text,'unknown') END campus,
 e.active,e.eligible AND coalesce((SELECT state FROM ranking.decision
 WHERE kind='event' AND subject=e.id::text ORDER BY id DESC LIMIT 1),'eligible') IN ('eligible','restored') eligible,e.occurred_at,e.id
 FROM engagement.event e JOIN scope USING(kind,target)
 LEFT JOIN analytics.audience a ON a.event=e.id
 WHERE e.action IN ('follow','like','save') AND e.occurred_at<$4
 UNION ALL
 SELECT v.day,v.actor,s.target,v.action,v.provider,v.surface,'',true,true,NULL,NULL
 FROM analytics.daily v JOIN scope s ON s.kind=v.kind AND s.target=v.target::text
 WHERE v.day >= ($3::timestamptz AT TIME ZONE 'Africa/Lagos')::date AND v.day < ($4::timestamptz AT TIME ZONE 'Africa/Lagos')::date
)
SELECT d::text,actor::text,target,action,provider,surface,campus,active,eligible
FROM facts ORDER BY d,occurred_at,id`

// Certify each whole day, including adjacent leases from different replicas.
// A source must cover every instant of the day to qualify.
const coverageSQL = `WITH days AS (
 SELECT t,t+interval '24 hours' z FROM generate_series($1::timestamptz,$2::timestamptz-interval '24 hours',interval '24 hours') t
), valid AS (
 SELECT t,key FROM days JOIN analytics.coverage c ON starts_at<z AND ends_at>t
 CROSS JOIN LATERAL unnest(array_append(c.sources,'collector')) key
 GROUP BY t,z,key HAVING range_agg(tstzrange(starts_at,ends_at)) @> tstzrange(t,z)
)
SELECT (t AT TIME ZONE 'Africa/Lagos')::date::text,array_agg(key) FROM valid GROUP BY t`

func (r *report) load(ctx context.Context, tx pgx.Tx, w interval) error {
	r.coverage = map[string]set{}
	rows, err := tx.Query(ctx, coverageSQL, w.start, w.end)
	if err != nil {
		return err
	}
	var d string
	var keys []string
	_, err = pgx.ForEachRow(rows, []any{&d, &keys}, func() error {
		r.coverage[d] = set{}
		for _, key := range keys {
			r.coverage[d][key] = true
		}
		return nil
	})
	if err != nil {
		return err
	}
	rows, err = tx.Query(ctx, factsSQL, r.artist, r.song, w.start, w.end)
	if err != nil {
		return err
	}
	var e fact
	_, err = pgx.ForEachRow(rows, []any{&e.day, &e.actor, &e.target, &e.action, &e.provider, &e.surface, &e.campus, &e.active, &e.eligible}, func() error {
		r.facts = append(r.facts, e)
		return nil
	})
	return err
}

func compare(current, previous object) object {
	changes := object{}
	a, _ := current["metrics"].(object)
	b, _ := previous["metrics"].(object)
	for k, v := range a {
		switch n := v.(type) {
		case int:
			old, ok := b[k].(int)
			if !ok {
				continue
			}
			change := object{"absolute": n - old, "percent": nil}
			if old > 0 {
				change["percent"] = 100 * float64(n-old) / float64(old)
			} else {
				change["reason"] = "nonpositive_baseline"
			}
			changes[k] = change
		case float64:
			if old, ok := b[k].(float64); ok {
				changes[k] = object{"percentage_points": n - old}
			}
		}
	}
	return changes
}

func (r report) build(ctx context.Context, tx pgx.Tx, w interval, period string) (object, error) {
	if err := r.load(ctx, tx, interval{w.previous().start, w.end}); err != nil {
		return nil, err
	}
	current, a := r.measure(w)
	prev, b := r.measure(w.previous())
	var returning any
	if a != nil && b != nil {
		n := 0
		for person := range a {
			if b[person] {
				n++
			}
		}
		returning = n
	}
	step := 24 * time.Hour
	if period == "12w" {
		step *= 7
	}
	series := []object{}
	for t := w.previous().start; t.Before(w.end); t = t.Add(step) {
		bucket, _ := r.measure(interval{t, t.Add(step)})
		series = append(series, bucket)
	}
	result := object{"period": period, "timezone": "Africa/Lagos", "generated_at": time.Now().UTC(), "current": current, "previous": prev, "returning_supporters": returning, "series": series, "song_id": r.song}
	if err := r.followers(ctx, tx, w, current); err != nil {
		return nil, err
	}
	if err := r.followers(ctx, tx, w.previous(), prev); err != nil {
		return nil, err
	}
	result["changes"] = compare(current, prev)
	var last *time.Time
	if err := tx.QueryRow(ctx, "SELECT max(ends_at) FROM analytics.coverage").Scan(&last); err != nil {
		return nil, err
	}
	result["covered_through"] = last
	if r.song == "" {
		m, _ := current["metrics"].(object)
		if songs, ok := m["song_views"].(map[string]int); ok {
			ids := []string{}
			for id := range songs {
				ids = append(ids, id)
			}
			sort.Slice(ids, func(i, j int) bool {
				if songs[ids[i]] == songs[ids[j]] {
					return ids[i] < ids[j]
				}
				return songs[ids[i]] > songs[ids[j]]
			})
			result["top_by_views"] = ids[:min(5, len(ids))]
		}
	}
	if r.song == "" && r.flags[modules.ReleaseReports] && r.flags[modules.SongReports] && period != "12w" {
		items, err := r.releases(ctx, tx, w)
		if err != nil {
			return nil, err
		}
		result["releases"] = items
	}
	subject := r.artist
	if r.song != "" {
		subject = r.song
	}
	var placements, awards json.RawMessage
	err := tx.QueryRow(ctx, historySQL, subject, r.artist).Scan(&placements, &awards)
	result["official"] = placements
	result["awards"] = awards
	return result, err
}

// Only the current official revision participates. Keep the requesting
// artist's allocation separate from the recording's full chart units.
const historySQL = `WITH ranks AS (
 SELECT o.series,o.starts_at,s.cadence,s.institution,p.position,p.units,
 lag(p.position) OVER (PARTITION BY o.series ORDER BY o.starts_at) previous,
 min(p.position) OVER (PARTITION BY o.series) peak,
 count(p.position) OVER (PARTITION BY o.series) appearances,
 (SELECT jsonb_agg(x) FROM jsonb_array_elements(c.result->'shares') x
 WHERE x->>'artist'=$2 AND ($1=$2 OR x->>'song'=$1)) allocation
 FROM charts.official o JOIN charts.series s ON s.id=o.series
 LEFT JOIN charts.placement p ON p.revision=o.revision AND p.subject::text=$1
 JOIN charts.proposal q ON q.id=o.revision LEFT JOIN charts.calculation c ON c.checksum=q.checksum
)
SELECT coalesce((SELECT jsonb_agg(r ORDER BY starts_at DESC,series) FROM ranks r WHERE position IS NOT NULL),'[]'),
 coalesce((SELECT jsonb_agg(jsonb_build_object('code',code,'earned_at',earned_at,'institution',institution_id) ORDER BY earned_at,code)
 FROM badges.award WHERE subject_id::text=$1 AND revoked_at IS NULL),'[]')`
