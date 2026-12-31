package app

import (
	"context"
	"errors"
	"net/http"
	"time"

	"campuscharts/api/internal/httpapi"
	"campuscharts/api/migrations"
	"github.com/jackc/pgx/v5/pgxpool"
)

// preflight shares a read-only deployment check between the API and worker.
// An empty deployment row is allowed before the first staff bootstrap.
func preflight(db *pgxpool.Pool, environment string) func(context.Context) error {
	verify := migrations.Verifier()
	return func(ctx context.Context) error {
		if db == nil {
			return errors.New("missing database pool")
		}
		if err := verify(ctx, db); err != nil {
			return err
		}
		if environment != "" {
			var mismatch bool
			if err := db.QueryRow(ctx, "SELECT EXISTS(SELECT FROM staff.deployment WHERE environment<>$1)", environment).Scan(&mismatch); err != nil {
				return err
			}
			if mismatch {
				return errors.New("staff deployment mismatch")
			}
		}
		return nil
	}
}

// Keep liveness independent. A stalled database should remove this replica
// from traffic without sending healthy processes into a restart loop.
func readiness(required bool, db *pgxpool.Pool, env string) http.HandlerFunc {
	var check func(context.Context) error
	if required {
		check = preflight(db, env)
	}
	return func(w http.ResponseWriter, r *http.Request) {
		if check != nil {
			ctx, cancel := context.WithTimeout(r.Context(), time.Second)
			defer cancel()
			if err := check(ctx); err != nil {
				httpapi.Error(w, r, http.StatusServiceUnavailable)
				return
			}
		}
		w.WriteHeader(http.StatusNoContent)
	}
}
