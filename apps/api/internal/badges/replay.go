package badges

import (
	"context"
	_ "embed"
	"fmt"
	"time"

	"campuscharts/api/internal/modules"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

//go:embed chart.sql
var chartSQL string

//go:embed fan.sql
var fanSQL string

//go:embed release.sql
var releaseSQL string

//go:embed reconcile.sql
var reconcileSQL string

// Reconcile derives the desired set from one consistent source snapshot.
// Full replay is deliberate for staging. A correction to week one can change
// a milestone months later, even if none of those placements changed.
func Reconcile(ctx context.Context, db *pgxpool.Pool, flags modules.Set) error {
	chart, fan, release := flags[modules.Awards], flags[modules.FanAwards], flags[modules.Releases]
	if !chart && !fan && !release {
		return nil
	}
	if chart {
		if err := Process(ctx, db); err != nil {
			return fmt.Errorf("legacy placements: %w", err)
		}
	}
	return pgx.BeginTxFunc(ctx, db, pgx.TxOptions{IsoLevel: pgx.RepeatableRead}, func(tx pgx.Tx) error {
		var acquired bool
		// Never queue a second worker with an already stale transaction snapshot.
		if err := tx.QueryRow(ctx, "SELECT pg_try_advisory_xact_lock(101013)").Scan(&acquired); err != nil || !acquired {
			return err
		}
		_, err := tx.Exec(ctx, `CREATE TEMP TABLE enabled_rules ON COMMIT DROP AS
 SELECT d.*,v.effective_from,CASE WHEN number>=59 THEN 'fan' WHEN number BETWEEN 49 AND 53 THEN 'release' ELSE 'chart' END source
 FROM badges.definition d JOIN badges.rule_version v USING(code) WHERE v.version=1 AND NOT paused AND CASE
 WHEN number>=59 THEN $1::boolean WHEN number BETWEEN 49 AND 53 THEN $2::boolean
 WHEN number BETWEEN 1 AND 9 OR number IN (14,17) OR number BETWEEN 25 AND 33 THEN $3 ELSE $4 END`, fan, release, chart, chart && flags[modules.Milestones])
		if err != nil {
			return err
		}
		for _, step := range []struct {
			name, sql string
			run       bool
		}{
			{"setup", `CREATE TEMP TABLE wanted(n integer,recipient uuid,institution uuid,token text,earned timestamptz,edition uuid,revision uuid,position integer,qualifying_at timestamptz) ON COMMIT DROP`, true},
			{"chart", chartSQL, chart || fan}, {"release", releaseSQL, release}, {"fan", fanSQL, fan},
		} {
			if step.run {
				if _, err = tx.Exec(ctx, step.sql); err != nil {
					return fmt.Errorf("%s evidence: %w", step.name, err)
				}
			}
		}
		if fan {
			if err = streaks(ctx, tx); err != nil {
				return err
			}
		}
		_, err = tx.Exec(ctx, reconcileSQL)
		return err
	})
}

// A greedy choice can steal the only song available in a later week.
// Reassign earlier choices with an augmenting path. At most four weeks
// participate, so the recursion depth is bounded independently of fan size.
func distinctSongs(weeks [][]string) bool {
	chosen := map[string]int{}
	var match func(int, map[string]bool) bool
	match = func(i int, seen map[string]bool) bool {
		for _, song := range weeks[i] {
			if seen[song] {
				continue
			}
			seen[song] = true
			if other, taken := chosen[song]; !taken || match(other, seen) {
				chosen[song] = i
				return true
			}
		}
		return false
	}
	for i := range weeks {
		if !match(i, map[string]bool{}) {
			return false
		}
	}
	return true
}

func streaks(ctx context.Context, tx pgx.Tx) error {
	rows, err := tx.Query(ctx, `SELECT actor,wk,array_agg(DISTINCT target) FROM activity WHERE kind='song'
 AND wk+interval '168 hours'<=now() GROUP BY actor,wk ORDER BY actor,wk`)
	if err != nil {
		return err
	}
	defer rows.Close()
	var previous string
	var last time.Time
	var weeks [][]string
	var grants [][]any
	for rows.Next() {
		var actor string
		var wk time.Time
		var songs []string
		if err = rows.Scan(&actor, &wk, &songs); err != nil {
			return err
		}
		if previous != actor || !last.Add(7*24*time.Hour).Equal(wk) {
			weeks = nil
		}
		previous, last = actor, wk
		weeks = append(weeks, songs)
		if len(weeks) == 4 {
			if distinctSongs(weeks) {
				grants = append(grants, []any{actor, wk.UTC().Format(time.RFC3339), wk.Add(7 * 24 * time.Hour), wk.Add(-21 * 24 * time.Hour)})
				weeks = nil
			} else {
				weeks = weeks[1:]
			}
		}
	}
	if err = rows.Err(); err != nil {
		return err
	}
	// pgx requires a drained result set before reusing the transaction connection.
	for _, g := range grants {
		if _, err = tx.Exec(ctx, "INSERT INTO wanted VALUES(70,$1,NULL,$2,$3,NULL,NULL,NULL,$4)", g...); err != nil {
			return err
		}
	}
	return nil
}
