package music

import (
	"context"

	"campuscharts/api/internal/platform/database"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

// ExpireDrafts never deletes a review record. Persist the warning in the
// owner's library and the event stream before starting the notice period.
func ExpireDrafts(ctx context.Context, db *pgxpool.Pool) error {
	return database.InTx(ctx, db, func(tx pgx.Tx) error {
		rows, err := tx.Query(ctx, `SELECT id::text FROM music.song WHERE published IS NULL
 AND updated_at<=now()-interval '166 days' AND (warned_at IS NULL OR warned_at<=now()-interval '14 days')
 AND NOT EXISTS(SELECT FROM music.submission WHERE song=music.song.id)
 ORDER BY updated_at LIMIT 100 FOR UPDATE SKIP LOCKED`)
		if err != nil {
			return err
		}
		ids, err := pgx.CollectRows(rows, pgx.RowTo[string])
		if err != nil {
			return err
		}
		for _, id := range ids {
			_, err = tx.Exec(ctx, `WITH warned AS (
 UPDATE music.song SET warned_at=now(),version=version+1 WHERE id=$1 AND warned_at IS NULL
 AND NOT EXISTS(SELECT FROM music.submission WHERE song=$1) RETURNING id,version)
 INSERT INTO music.event(song,version,kind) SELECT id,version,'DraftExpiryWarning' FROM warned`, id)
			if err != nil {
				return err
			}
			_, err = tx.Exec(ctx, `DELETE FROM music.song WHERE id=$1 AND published IS NULL AND updated_at<=now()-interval '180 days'
 AND warned_at<=now()-interval '14 days' AND NOT EXISTS(SELECT FROM music.submission WHERE song=$1)`, id)
			if err != nil {
				return err
			}
		}
		return nil
	})
}
