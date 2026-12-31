// Command migrate runs separately so runtime roles never need schema privileges.
package main

import (
	"context"
	"errors"
	"flag"
	"os"
	"time"

	"campuscharts/api/internal/platform/database"
	"campuscharts/api/internal/platform/logging"
	"campuscharts/api/migrations"
	"github.com/jackc/pgx/v5/pgconn"
)

func main() {
	baseline := flag.Bool("baseline-001", false, "record a manually verified existing 001 schema without replaying it")
	flag.Parse()
	log := logging.New(os.Stderr, "migrate", 0)
	if flag.NArg() != 0 {
		flag.Usage()
		os.Exit(2)
	}
	if err := run(*baseline); err != nil {
		// Report a diagnostic code without printing SQL, connection strings or row data.
		code := "check MIGRATION_DATABASE_URL, permissions and migration history"
		var pgErr *pgconn.PgError
		if errors.As(err, &pgErr) {
			code = pgErr.Code
		}
		log.Error("migration failed", "diagnostic", code)
		os.Exit(1)
	}
	log.Info("migration complete", "baseline", *baseline)
}

func run(baseline bool) error {
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Minute)
	defer cancel()
	pool, err := database.Open(ctx, os.Getenv("MIGRATION_DATABASE_URL"))
	if err != nil {
		return err
	}
	defer pool.Close()
	return migrations.Apply(ctx, pool, baseline)
}
