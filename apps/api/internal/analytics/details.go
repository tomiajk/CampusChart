package analytics

import (
	"campuscharts/api/internal/modules"
	"context"
	"github.com/jackc/pgx/v5"
	"time"
)

// Each follower belongs to one institution at the boundary. An artist's
// dated membership takes precedence over optional fan affiliation.
func (r report) followers(ctx context.Context, tx pgx.Tx, w interval, bucket object) error {
	m, _ := bucket["metrics"].(object)
	if r.song != "" || !r.flags[modules.Audience] || m["active_follow"] == nil {
		return nil
	}
	reasons := bucket["unavailable"].(object)
	m["follower_institutions"] = nil
	for d := w.start; d.Before(w.end); d = d.AddDate(0, 0, 1) {
		if !r.coverage[date(d)][modules.Audience] {
			reasons["follower_institutions"] = "disabled"
			return nil
		}
	}
	rows, err := tx.Query(ctx, `WITH latest AS (
 SELECT DISTINCT ON(actor) actor,active,eligible,id FROM engagement.event
 WHERE kind='artist' AND target=$1 AND action='follow' AND occurred_at<$2
 ORDER BY actor,occurred_at DESC,id DESC
 )
 SELECT coalesce(p.institution_id::text,f.school,CASE WHEN NOT EXISTS(SELECT FROM profiles.owner WHERE account_id=l.actor) THEN 'unknown' ELSE 'missing' END),count(*) FROM latest l
 LEFT JOIN profiles.artist a ON a.account_id=l.actor
 LEFT JOIN membership.period p ON p.artist_id=a.id AND p.starts_at<$2 AND (p.ends_at IS NULL OR p.ends_at>=$2)
 LEFT JOIN LATERAL (SELECT coalesce(institution::text,'unknown') school FROM analytics.affiliation
 WHERE account=l.actor AND changed_at<$2 ORDER BY changed_at DESC LIMIT 1) f ON true
 WHERE l.active AND l.eligible AND coalesce((SELECT state FROM ranking.decision WHERE kind='event' AND subject=l.id::text ORDER BY id DESC LIMIT 1),'eligible') IN ('eligible','restored')
 GROUP BY 1`, r.artist, w.end)
	if err != nil {
		return err
	}
	cells := map[string]int{}
	total, largest := 0, 0
	var school string
	var n int
	_, err = pgx.ForEachRow(rows, []any{&school, &n}, func() error {
		cells[school] = n
		total += n
		largest = max(largest, n)
		return nil
	})
	if err != nil {
		return err
	}
	if total != m["active_follow"] || cells["missing"] != 0 {
		reasons["follower_institutions"] = "missing_snapshot"
		return nil
	}
	for _, v := range cells {
		if v < 10 {
			reasons["follower_institutions"] = "restricted"
			return nil
		}
	}
	m["follower_institutions"] = cells
	if total > 0 {
		m["largest_group_pct"] = 100 * float64(largest) / float64(total)
	}
	return nil
}

// Use a deterministic selection of five recent releases. Always anchor on
// the original publication, even if a later edit or archive changed visibility.
func (r report) releases(ctx context.Context, tx pgx.Tx, w interval) ([]object, error) {
	rows, err := tx.Query(ctx, `SELECT a.song::text,((min(p.published_at) AT TIME ZONE 'Africa/Lagos')::date+1)::text
 FROM analytics.access a JOIN music.submission p ON p.song=a.song
 WHERE a.artist=$1 AND p.published_at<$2 GROUP BY a.song ORDER BY min(p.published_at) DESC,a.song LIMIT 5`, r.artist, w.end)
	if err != nil {
		return nil, err
	}
	type release struct{ song, first string }
	list, err := pgx.CollectRows(rows, func(row pgx.CollectableRow) (release, error) {
		var v release
		err := row.Scan(&v.song, &v.first)
		return v, err
	})
	if err != nil {
		return nil, err
	}
	items := []object{}
	for _, v := range list {
		start, err := time.ParseInLocation(time.DateOnly, v.first, w.end.Location())
		if err != nil {
			return nil, err
		}
		span := interval{start, start.Add(w.end.Sub(w.start))}
		item := object{"song_id": v.song, "start": v.first, "end_exclusive": date(span.end), "status": "incomplete", "metrics": nil}
		if !span.end.After(w.end) {
			if start.Before(window(time.Now(), "12w").previous().start) {
				item["status"] = "expired"
			} else {
				song := report{artist: r.artist, song: v.song, first: v.first, flags: r.flags}
				if err := song.load(ctx, tx, span); err != nil {
					return nil, err
				}
				item, _ = song.measure(span)
				item["song_id"] = v.song
			}
		}
		items = append(items, item)
	}
	return items, nil
}
