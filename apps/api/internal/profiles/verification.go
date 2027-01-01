package profiles

import (
	"context"
	"errors"
	"net/http"

	"campuscharts/api/internal/identity"
	"github.com/jackc/pgx/v5"
)

// The applicant requests review of the public identity, never a student
// credential. A retry returns the existing pending state without another event.
func (s service) verification(w http.ResponseWriter, r *http.Request) {
	s.guard(w, r, func(ctx context.Context, tx pgx.Tx, o identity.Owner) (int, any, error) {
		var id, state string
		err := tx.QueryRow(ctx, `SELECT a.id::text,CASE WHEN verified THEN 'verified'
 WHEN verification_requested_at IS NOT NULL THEN 'pending'
 WHEN verification_declined_at IS NOT NULL THEN 'declined' ELSE 'available' END
 FROM profiles.artist a JOIN profiles.owner p USING(account_id)
 WHERE account_id=$1 AND inactive_since IS NULL AND NOT p.suspended FOR UPDATE OF p,a`, o.ID).Scan(&id, &state)
		if errors.Is(err, pgx.ErrNoRows) {
			return 404, nil, nil
		}
		if err != nil {
			return 0, nil, err
		}
		if r.Method == http.MethodPost && state != "pending" {
			if state == "verified" {
				return 409, nil, nil
			}
			// Bind the new request to a fresh profile version so an older reviewer
			// cannot act on a resubmission using a previously loaded form.
			if _, err = tx.Exec(ctx, "UPDATE profiles.owner SET version=version+1 WHERE account_id=$1", o.ID); err != nil {
				return 0, nil, err
			}
			if _, err = tx.Exec(ctx, "UPDATE profiles.artist SET verification_requested_at=now(),verification_declined_at=NULL WHERE id=$1", id); err != nil {
				return 0, nil, err
			}
			if err = event(ctx, tx, id, o.ID, "ArtistVerificationRequested"); err != nil {
				return 0, nil, err
			}
			state = "pending"
		}
		return 200, object{"state": state}, nil
	})
}

// Only independent moderators can see the oldest actionable requests.
func (s service) verificationQueue(w http.ResponseWriter, r *http.Request) {
	s.guard(w, r, func(ctx context.Context, tx pgx.Tx, o identity.Owner) (int, any, error) {
		if !o.Staff || !o.Fresh {
			return 403, nil, nil
		}
		var items []object
		err := tx.QueryRow(ctx, `SELECT coalesce(jsonb_agg(q),'[]') FROM (
 SELECT a.id,p.username,a.verification_requested_at AS requested_at
 FROM profiles.artist a JOIN profiles.owner p USING(account_id)
 WHERE a.verification_requested_at IS NOT NULL AND a.account_id<>$1
 AND a.inactive_since IS NULL AND NOT p.suspended
 AND NOT EXISTS(SELECT FROM identity.deletion d WHERE d.account_id=a.account_id)
 ORDER BY a.verification_requested_at,a.id LIMIT 50) q`, o.ID).Scan(&items)
		return 200, object{"items": items}, err
	})
}
