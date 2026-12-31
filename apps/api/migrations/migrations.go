// Package migrations embeds the ordered SQL shipped with the deployment tool.
package migrations

import (
	"context"
	"crypto/sha256"
	"embed"
	"errors"
	"fmt"
	"io/fs"
	"strings"

	"campuscharts/api/internal/platform/database"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

//go:embed *.sql
var files embed.FS

type migration struct {
	name, sql, checksum string
}

func load(source fs.FS) ([]migration, error) {
	names, err := fs.Glob(source, "*.sql")
	if err != nil {
		return nil, err
	}
	var plan []migration
	for i, name := range names {
		if !strings.HasPrefix(name, fmt.Sprintf("%03d_", i+1)) {
			return nil, fmt.Errorf("unexpected migration sequence at %s", name)
		}
		raw, err := fs.ReadFile(source, name)
		if err != nil {
			return nil, err
		}
		// Windows Git checkouts and Linux builds must produce identical digests.
		sql := strings.ReplaceAll(string(raw), "\r\n", "\n")
		digest := fmt.Sprintf("%x", sha256.Sum256([]byte(sql)))
		if name == "001_badges.sql" {
			// The immutable staging script predates the runner. Remove only its known
			// outer wrapper so COMMIT cannot release our lock before history is recorded.
			_, body, ok := strings.Cut(sql, "\nBEGIN;\n")
			body, end := strings.CutSuffix(strings.TrimSpace(body), "\nCOMMIT;")
			if !ok || !end {
				return nil, errors.New("unexpected migration 001 wrapper")
			}
			sql = body
		}
		if strings.TrimSpace(sql) == "" {
			return nil, fmt.Errorf("empty migration %s", name)
		}
		plan = append(plan, migration{name, sql, digest})
	}
	return plan, nil
}

// Apply serializes deploys and commits the pending batch with its history.
// baseline is an explicit operator assertion that 001 was applied manually.
func Apply(ctx context.Context, pool *pgxpool.Pool, baseline bool) error {
	plan, err := load(files)
	if err != nil {
		return err
	}
	return database.InTx(ctx, pool, func(tx pgx.Tx) error {
		return apply(ctx, tx, plan, baseline)
	})
}

func apply(ctx context.Context, tx pgx.Tx, plan []migration, baseline bool) error {
	// A transaction-scoped lock releases automatically on rollback or disconnect.
	if _, err := tx.Exec(ctx, "SELECT pg_advisory_xact_lock(742301915)"); err != nil {
		return fmt.Errorf("lock migrations: %w", err)
	}
	if _, err := tx.Exec(ctx, `CREATE SCHEMA IF NOT EXISTS cc_meta;
 CREATE TABLE IF NOT EXISTS cc_meta.migrations (
 version integer PRIMARY KEY CHECK(version>0),
 filename text NOT NULL UNIQUE,
 sha256 text NOT NULL CHECK(length(sha256)=64),
 recorded_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 baselined boolean NOT NULL
 )`); err != nil {
		return fmt.Errorf("initialize migration history: %w", err)
	}
	n, err := history(ctx, tx, plan)
	if err != nil {
		return err
	}
	if baseline {
		if n != 0 || len(plan) == 0 || plan[0].name != "001_badges.sql" {
			return errors.New("baseline requires empty history and migration 001")
		}
		// Check the expected relations before accepting the operator's assertion.
		// This cannot prove that all constraints match the original script.
		if _, err := tx.Exec(ctx, `SELECT d.code,p.edition,a.id,c.times_earned FROM badges.definition d,
 badges.placement p,badges.award a,badges.collection c LIMIT 0`); err != nil {
			return fmt.Errorf("verify legacy badge schema: %w", err)
		}
		plan = plan[:1]
	}
	for i := n; i < len(plan); i++ {
		m := plan[i]
		if !baseline {
			if _, err := tx.Exec(ctx, m.sql); err != nil {
				return fmt.Errorf("apply %s: %w", m.name, err)
			}
		}
		if _, err := tx.Exec(ctx, "INSERT INTO cc_meta.migrations(version,filename,sha256,baselined) VALUES ($1,$2,$3,$4)", i+1, m.name, m.checksum, baseline); err != nil {
			return fmt.Errorf("record %s: %w", m.name, err)
		}
	}
	return nil
}

type reader interface {
	Query(context.Context, string, ...any) (pgx.Rows, error)
}

// history verifies a contiguous prefix. A deploy may have pending files,
// whereas a running process must match the entire embedded plan.
func history(ctx context.Context, db reader, plan []migration) (int, error) {
	rows, err := db.Query(ctx, "SELECT version,filename,sha256 FROM cc_meta.migrations ORDER BY version")
	if err != nil {
		return 0, err
	}
	defer rows.Close()
	n := 0
	for rows.Next() {
		var v int
		var name, digest string
		if err := rows.Scan(&v, &name, &digest); err != nil {
			return 0, err
		}
		if n >= len(plan) || v != n+1 || name != plan[n].name || digest != plan[n].checksum {
			return 0, fmt.Errorf("migration history mismatch at version %d", v)
		}
		n++
	}
	if err := rows.Err(); err != nil {
		return 0, err
	}
	return n, nil
}

// Verifier hashes the embedded SQL once per process setup. Probes only
// read the ledger, so the runtime role needs no schema ownership or DDL.
func Verifier() func(context.Context, *pgxpool.Pool) error {
	plan, err := load(files)
	return func(ctx context.Context, pool *pgxpool.Pool) error {
		if err != nil {
			return err
		}
		n, e := history(ctx, pool, plan)
		if e != nil {
			return e
		}
		if n != len(plan) {
			return errors.New("pending database migrations")
		}
		return nil
	}
}
