package identity

import (
	"context"
	"errors"
	"net/http"

	"campuscharts/api/internal/config"
	"campuscharts/api/internal/httpapi"
	"campuscharts/api/internal/platform/database"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"
)

// Owner is authenticated inside the same transaction as the protected write.
// Downstream modules receive no credential material or caller-supplied ID.
type Owner struct {
	// Confirm binds an independently reviewed command to the locked revision.
	// The production staff guard supplies it for protected domain operations.
	Confirm func(revision, payload string) (bool, error)
	// SessionID binds a second staff credential to this exact login.
	SessionID             string
	ID                    string
	Staff, Fresh, Founder bool
	// Security queues a mandatory warning inside the current owner transaction.
	Security func(string) error
}

// Owned runs after the account lock is held. A rejected operation rolls back
// all changes, unlike an M01 challenge denial which must persist its counter.
type Owned func(context.Context, pgx.Tx, Owner) (int, any, error)

// Guard binds an action to the current session and renders only after commit.
type Guard func(http.ResponseWriter, *http.Request, Owned)

// Protect reuses M01 session validation and the browser mutation policy.
func Protect(pool *pgxpool.Pool, c config.Identity) Guard {
	s := newService(pool, c, nil)
	return func(w http.ResponseWriter, r *http.Request, action Owned) {
		if !httpapi.SafeRequest(r) {
			httpapi.Error(w, r, 403)
			return
		}
		code := 0
		var body any
		denied := errors.New("operation rejected")
		err := database.InTx(r.Context(), pool, func(tx pgx.Tx) error {
			op := operation{service: s, ctx: r.Context(), tx: tx, req: r}
			if err := op.authenticate(false); err != nil {
				if errors.Is(err, pgx.ErrNoRows) {
					code = 401
					return denied
				}
				return err
			}
			var deleting bool
			if err := op.row("SELECT EXISTS(SELECT FROM identity.deletion WHERE account_id=$1)", op.account).Scan(&deleting); err != nil {
				return err
			}
			if deleting && r.URL.Path != "/v1/me/restore" {
				code = 403
				return denied
			}
			var err error
			code, body, err = action(op.ctx, tx, Owner{SessionID: op.session, ID: op.account, Staff: op.staff, Founder: op.founder, Fresh: op.fresh, Security: op.notify})
			if err != nil {
				return err
			}
			if code >= 400 {
				return denied
			}
			return nil
		})
		if err != nil && !errors.Is(err, denied) {
			code = 503
			var pe *pgconn.PgError
			if errors.As(err, &pe) && (pe.Code == "23505" || pe.Code == "23P01") {
				code = 409
			}
		}
		if code >= 400 {
			httpapi.Error(w, r, code)
			return
		}
		// Storage and response streaming must run after the connection is released.
		if next, ok := body.(http.HandlerFunc); ok {
			next(w, r)
			return
		}
		if body == nil {
			w.WriteHeader(code)
			return
		}
		httpapi.JSON(w, r, code, body)
	}
}

// Erase removes credentials and dependent proofs only after the cleanup
// worker locks the expired deletion. No authentication path can survive it.
func Erase(ctx context.Context, tx pgx.Tx, id string) error {
	for _, q := range []string{
		"DELETE FROM identity.delivery WHERE challenge_id IN (SELECT id FROM identity.challenge WHERE account_id=$1 OR target IN (SELECT email FROM identity.account WHERE id=$1 UNION SELECT phone FROM identity.account WHERE id=$1))",
		"DELETE FROM identity.challenge WHERE account_id=$1 OR target IN (SELECT email FROM identity.account WHERE id=$1 UNION SELECT phone FROM identity.account WHERE id=$1)",
		"DELETE FROM identity.proof WHERE account_id=$1",
		"DELETE FROM identity.backup WHERE account_id=$1",
		"DELETE FROM identity.google WHERE account_id=$1",
		"DELETE FROM identity.session WHERE account_id=$1",
		"DELETE FROM identity.activation WHERE account_id=$1",
		"UPDATE identity.activity SET account_id=NULL WHERE account_id=$1",
		"DELETE FROM identity.account WHERE id=$1",
	} {
		if _, err := tx.Exec(ctx, q, id); err != nil {
			return err
		}
	}
	return nil
}
