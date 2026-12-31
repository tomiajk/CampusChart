package profiles

import (
	"context"
	"errors"
	"net/http"

	"campuscharts/api/internal/identity"
	"campuscharts/api/internal/platform/database"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

func (s service) deletion(restore bool) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		s.guard(w, r, func(ctx context.Context, tx pgx.Tx, o identity.Owner) (int, any, error) {
			if !o.Fresh {
				return 403, nil, nil
			}
			if restore {
				tag, e := tx.Exec(ctx, "DELETE FROM identity.deletion WHERE account_id=$1 AND due_at>clock_timestamp()", o.ID)
				if e != nil || tag.RowsAffected() == 0 {
					return 409, nil, e
				}
				if err := o.Security("account_restored"); err != nil {
					return 0, nil, err
				}
				return 204, nil, event(ctx, tx, o.ID, o.ID, "AccountRestored")
			}
			if _, e := tx.Exec(ctx, "INSERT INTO identity.deletion(account_id) VALUES($1)", o.ID); e != nil {
				return 0, nil, e
			}
			// Require a new login and step-up before restoration. No pending proof
			// from before the deletion request should be able to undo it.
			if _, e := tx.Exec(ctx, "UPDATE identity.account SET generation=generation+1 WHERE id=$1", o.ID); e != nil {
				return 0, nil, e
			}
			if _, e := tx.Exec(ctx, "UPDATE identity.session SET revoked_at=now() WHERE account_id=$1 AND revoked_at IS NULL", o.ID); e != nil {
				return 0, nil, e
			}
			if err := o.Security("deletion_requested"); err != nil {
				return 0, nil, err
			}
			return 202, nil, event(ctx, tx, o.ID, o.ID, "AccountDeletionRequested")
		})
	}
}

// Cleanup locks the same account as restoration and rechecks the deadline.
// SQL erasure and its completion record commit together. Media cleanup can
// catch up later without blocking erasure when object storage is offline.
func Cleanup(ctx context.Context, p *pgxpool.Pool) error {
	for range 25 {
		err := database.InTx(ctx, p, func(tx pgx.Tx) error {
			var id, artist string
			err := tx.QueryRow(ctx, `SELECT a.id::text FROM identity.account a JOIN identity.deletion d ON d.account_id=a.id
 WHERE d.due_at<=now() ORDER BY d.due_at LIMIT 1 FOR UPDATE OF a SKIP LOCKED`).Scan(&id)
			if err != nil {
				return err
			}
			err = tx.QueryRow(ctx, `SELECT coalesce(a.id::text,'') FROM identity.deletion d LEFT JOIN profiles.artist a USING(account_id)
 WHERE d.account_id=$1 AND d.due_at<=now() FOR UPDATE OF d`, id).Scan(&artist)
			if err != nil {
				return err
			}
			if _, err = tx.Exec(ctx, "UPDATE profiles.media SET state='discard' WHERE account_id=$1", id); err != nil {
				return err
			}
			if _, err = tx.Exec(ctx, `INSERT INTO profiles.cleanup(account_id,artist_id,media_completed_at)
 VALUES($1,nullif($2,'')::uuid,CASE WHEN NOT EXISTS(SELECT FROM profiles.media WHERE account_id=$1) THEN now() END)`, id, artist); err != nil {
				return err
			}
			if err = event(ctx, tx, id, id, "AccountErased"); err != nil {
				return err
			}
			return identity.Erase(ctx, tx, id)
		})
		if errors.Is(err, pgx.ErrNoRows) {
			return nil
		}
		if err != nil {
			return err
		}
	}
	return nil
}
