package migrations

import (
	"context"
	"errors"
	"os"
	"strings"
	"testing"
	"testing/fstest"
	"time"

	"campuscharts/api/internal/platform/database"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
)

func TestPlan(t *testing.T) {
	source := fstest.MapFS{"001_badges.sql": {Data: []byte("-- old\nBEGIN;\nSELECT 1;\nCOMMIT;\n")}}
	plan, err := load(source)
	if err != nil || plan[0].sql != "SELECT 1;" {
		t.Fatal("legacy wrapper", err)
	}
	source["001_badges.sql"].Data = []byte(strings.ReplaceAll(string(source["001_badges.sql"].Data), "\n", "\r\n"))
	win, err := load(source)
	if err != nil || win[0].checksum != plan[0].checksum {
		t.Fatal("line endings changed checksum")
	}
	source["003_gap.sql"] = &fstest.MapFile{Data: []byte("SELECT 2;")}
	if _, err := load(source); err == nil {
		t.Fatal("accepted migration gap")
	}
}

func TestHistory(t *testing.T) {
	url := os.Getenv("TEST_DATABASE_URL")
	if url == "" {
		t.Skip("requires disposable migrated PostgreSQL")
	}
	ctx, cancel := context.WithTimeout(t.Context(), 20*time.Second)
	defer cancel()
	pool, err := database.Open(ctx, url)
	if err != nil {
		t.Fatal(err)
	}
	defer pool.Close()
	plan, err := load(files)
	if err != nil {
		t.Fatal(err)
	}
	// Keep the real ledger intact even when testing invalid history. The
	// deployment lock prevents other migrators observing a partial batch.
	abort := errors.New("rollback probe")
	err = database.InTx(ctx, pool, func(tx pgx.Tx) error {
		if err := apply(ctx, tx, plan, false); err != nil {
			return err
		}
		if err := apply(ctx, tx, plan, false); err != nil {
			return err
		}
		bad := append([]migration(nil), plan...)
		bad[0].checksum = "changed"
		if err := apply(ctx, tx, bad, false); err == nil {
			return errors.New("checksum mismatch went unnoticed")
		}
		if err := apply(ctx, tx, plan, true); err == nil {
			return errors.New("accepted second baseline")
		}
		return abort
	})
	if !errors.Is(err, abort) {
		t.Fatal(err)
	}
}

// A failed later migration must undo both earlier DDL and its ledger row.
func TestBatchRollback(t *testing.T) {
	url := os.Getenv("TEST_DATABASE_URL")
	if url == "" {
		t.Skip("requires disposable migrated PostgreSQL")
	}
	ctx, cancel := context.WithTimeout(t.Context(), 15*time.Second)
	defer cancel()
	pool, err := database.Open(ctx, url)
	if err != nil {
		t.Fatal(err)
	}
	defer pool.Close()
	plan, err := load(files)
	if err != nil {
		t.Fatal(err)
	}
	count := len(plan)
	plan = append(plan, migration{"probe.sql", "CREATE TEMP TABLE migration_probe(id int)", strings.Repeat("a", 64)},
		migration{"fail.sql", "SELECT 1/0", strings.Repeat("b", 64)})
	err = database.InTx(ctx, pool, func(tx pgx.Tx) error { return apply(ctx, tx, plan, false) })
	if err == nil || !strings.Contains(err.Error(), "apply fail.sql") {
		t.Fatalf("expected final statement failure, got %v", err)
	}
	var actual int
	if err := pool.QueryRow(ctx, "SELECT count(*) FROM cc_meta.migrations").Scan(&actual); err != nil || actual != count {
		t.Fatalf("unexpected history count %d: %v", actual, err)
	}
}

// Simulate the pre-runner state inside a rolled-back transaction. Other
// sessions never see the temporary change to the migration ledger.
func TestLegacyBaseline(t *testing.T) {
	url := os.Getenv("TEST_DATABASE_URL")
	if url == "" {
		t.Skip("requires disposable migrated PostgreSQL")
	}
	ctx, cancel := context.WithTimeout(t.Context(), 15*time.Second)
	defer cancel()
	pool, err := database.Open(ctx, url)
	if err != nil {
		t.Fatal(err)
	}
	defer pool.Close()
	plan, err := load(files)
	if err != nil {
		t.Fatal(err)
	}
	abort := errors.New("finish baseline probe")
	err = database.InTx(ctx, pool, func(tx pgx.Tx) error {
		if _, err := tx.Exec(ctx, "SELECT pg_advisory_xact_lock(742301915)"); err != nil {
			return err
		}
		if _, err := tx.Exec(ctx, "DELETE FROM cc_meta.migrations"); err != nil {
			return err
		}
		if err := apply(ctx, tx, plan, true); err != nil {
			return err
		}
		var marked bool
		if err := tx.QueryRow(ctx, "SELECT baselined FROM cc_meta.migrations WHERE version=1").Scan(&marked); err != nil {
			return err
		}
		if !marked {
			return errors.New("missing baseline marker")
		}
		return abort
	})
	if !errors.Is(err, abort) {
		t.Fatal(err)
	}
}

// Hold the deployment lock on one session. A second session must hit its
// lock timeout, then succeed once the first transaction releases the lock.
func TestDeploymentLock(t *testing.T) {
	url := os.Getenv("TEST_DATABASE_URL")
	if url == "" {
		t.Skip("requires disposable migrated PostgreSQL")
	}
	ctx, cancel := context.WithTimeout(t.Context(), 15*time.Second)
	defer cancel()
	first, err := database.Open(ctx, url)
	if err != nil {
		t.Fatal(err)
	}
	defer first.Close()
	second, err := database.Open(ctx, url)
	if err != nil {
		t.Fatal(err)
	}
	defer second.Close()
	plan, err := load(files)
	if err != nil {
		t.Fatal(err)
	}
	err = database.InTx(ctx, first, func(tx pgx.Tx) error {
		if err := apply(ctx, tx, plan, false); err != nil {
			return err
		}
		blocked := database.InTx(ctx, second, func(other pgx.Tx) error {
			if _, err := other.Exec(ctx, "SET LOCAL lock_timeout='150ms'"); err != nil {
				return err
			}
			return apply(ctx, other, plan, false)
		})
		var pgErr *pgconn.PgError
		if !errors.As(blocked, &pgErr) || pgErr.Code != "55P03" || !strings.Contains(blocked.Error(), "lock migrations") {
			return errors.New("second deployment did not wait for advisory lock")
		}
		return nil
	})
	if err != nil {
		t.Fatal(err)
	}
	if err := Apply(ctx, second, false); err != nil {
		t.Fatal(err)
	}
}
