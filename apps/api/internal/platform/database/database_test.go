package database

import (
	"context"
	"errors"
	"os"
	"testing"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

func TestPoolSettings(t *testing.T) {
	for _, url := range []string{"", "postgres://localhost/db?pool_max_conns=0", "postgres://localhost/db?pool_min_conns=4&pool_max_conns=2", "postgres://localhost/db?pool_health_check_period=0s"} {
		if p, err := Open(t.Context(), url); err == nil {
			p.Close()
			t.Fatal("accepted invalid settings")
		}
	}
	p, err := Open(t.Context(), "postgres://localhost/db?pool_max_conns=3&pool_max_conn_idle_time=1m")
	if err != nil {
		t.Fatal(err)
	}
	defer p.Close()
	cfg := p.Config()
	if cfg.MaxConns != 3 || cfg.MaxConnIdleTime != time.Minute || cfg.ConnConfig.ConnectTimeout != 5*time.Second {
		t.Fatal("pool settings not applied")
	}
}

func TestTransaction(t *testing.T) {
	url := os.Getenv("TEST_DATABASE_URL")
	if url == "" {
		t.Skip("requires disposable PostgreSQL")
	}
	ctx, cancel := context.WithTimeout(t.Context(), 15*time.Second)
	defer cancel()
	// A single session makes temporary table visibility deterministic.
	cfg, err := pgxpool.ParseConfig(url)
	if err != nil {
		t.Fatal(err)
	}
	cfg.MaxConns, cfg.MinConns, cfg.MinIdleConns = 1, 0, 0
	p, err := pgxpool.NewWithConfig(ctx, cfg)
	if err != nil {
		t.Fatal(err)
	}
	defer p.Close()
	// Temporary tables survive only successful commits on this session.
	for _, mode := range []string{"commit", "error", "cancel", "panic"} {
		t.Run(mode, func(t *testing.T) {
			op, stop := context.WithCancel(ctx)
			defer stop()
			sentinel := errors.New("abort")
			var panicked any
			var result error
			func() {
				defer func() { panicked = recover() }()
				result = InTx(op, p, func(tx pgx.Tx) error {
					if _, err := tx.Exec(op, "CREATE TEMP TABLE phase2_probe(id int)"); err != nil {
						return err
					}
					switch mode {
					case "error":
						return sentinel
					case "cancel":
						stop()
					case "panic":
						panic(sentinel)
					}
					return nil
				})
			}()
			if mode == "panic" && panicked != sentinel || mode != "panic" && panicked != nil {
				t.Fatalf("unexpected panic %v", panicked)
			}
			want := map[string]error{"error": sentinel, "cancel": context.Canceled}[mode]
			if !errors.Is(result, want) {
				t.Fatalf("unexpected transaction result %v", result)
			}
			if p.Stat().AcquiredConns() != 0 {
				t.Fatal("transaction retained connection")
			}
			var exists bool
			if err := p.QueryRow(ctx, "SELECT to_regclass('pg_temp.phase2_probe') IS NOT NULL").Scan(&exists); err != nil {
				t.Fatal(err)
			}
			if exists != (mode == "commit") {
				t.Fatalf("unexpected table visibility %v", exists)
			}
			if exists {
				if _, err := p.Exec(ctx, "DROP TABLE pg_temp.phase2_probe"); err != nil {
					t.Fatal(err)
				}
			}
		})
	}
}
