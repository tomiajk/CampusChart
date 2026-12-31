// Package integration runs the existing psql fixture on disposable PostgreSQL.
package integration

import (
	"context"
	"os"
	"strings"
	"testing"
	"time"

	"campuscharts/api/internal/platform/database"
)

func TestBadgeSQL(t *testing.T) {
	url := os.Getenv("TEST_DATABASE_URL")
	if url == "" {
		t.Skip("requires a disposable empty migrated database")
	}
	ctx, cancel := context.WithTimeout(t.Context(), 15*time.Second)
	defer cancel()
	pool, err := database.Open(ctx, url)
	if err != nil {
		t.Fatal(err)
	}
	defer pool.Close()
	fixture, err := os.ReadFile("../badges.sql")
	if err != nil {
		t.Fatal(err)
	}
	process, err := os.ReadFile("../../internal/badges/process.sql")
	if err != nil {
		t.Fatal(err)
	}
	// pgx speaks PostgreSQL directly. Expand the psql-only include here
	// so the CLI and Go suites share the same assertions and rollback.
	sql := strings.ReplaceAll(string(fixture), `\ir ../internal/badges/process.sql`, string(process))
	if _, err := pool.Exec(ctx, sql); err != nil {
		t.Fatal(err)
	}
}
