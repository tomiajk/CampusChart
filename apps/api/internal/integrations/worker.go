package integrations

import (
	"context"
	"errors"

	"campuscharts/api/internal/config"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

// Revoke claims a short lease before contacting Google. No database lock is
// held during network IO. A crash leaves the encrypted task available again.
func Revoke(ctx context.Context, db *pgxpool.Pool, c config.Providers, adapter Adapter) error {
	if _, err := db.Exec(ctx, "DELETE FROM integrations.flow WHERE expires<=now()"); err != nil {
		return err
	}
	// Expired credentials require explicit reconnection. Bound retention even
	// when the owner never comes back to the application.
	if _, err := db.Exec(ctx, "DELETE FROM integrations.connection WHERE connected_at<now()-interval '28 days'"); err != nil {
		return err
	}
	// Never retain abandoned preview data or failed revocation secrets forever.
	for _, q := range []string{"DELETE FROM integrations.revocation WHERE created_at<now()-interval '6 days'", "DELETE FROM integrations.claim WHERE state='unconfirmed' AND created_at<now()-interval '1 day'"} {
		if _, err := db.Exec(ctx, q); err != nil {
			return err
		}
	}
	var failures error
	for range 10 {
		var id, artist string
		var data []byte
		var attempts int
		err := db.QueryRow(ctx, `UPDATE integrations.revocation SET due=now()+interval '2 minutes' WHERE id=(
 SELECT id FROM integrations.revocation WHERE due<=now() AND attempts<6 ORDER BY due LIMIT 1 FOR UPDATE SKIP LOCKED)
 RETURNING id::text,artist::text,credential,attempts`).Scan(&id, &artist, &data, &attempts)
		if errors.Is(err, pgx.ErrNoRows) {
			break
		}
		if err != nil {
			return err
		}
		t, err := token(c, artist, id, data)
		if err == nil {
			err = adapter.Revoke(ctx, t)
		}
		if err == nil {
			_, err = db.Exec(ctx, "DELETE FROM integrations.revocation WHERE id=$1", id)
		} else {
			failures = unavailable
			_, err = db.Exec(ctx, "UPDATE integrations.revocation SET attempts=attempts+1,due=now()+interval '5 minutes'*$2 WHERE id=$1", id, 1<<attempts)
		}
		if err != nil {
			return err
		}
	}
	return failures
}
