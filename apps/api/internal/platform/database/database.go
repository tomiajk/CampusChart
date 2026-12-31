// Package database owns PostgreSQL connection and transaction lifetimes.
// Feature packages retain ownership of their SQL and business rules.
package database

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

// Open creates one pool per process. The caller closes it after draining work.
// Keep connections lazy so a database outage cannot break HTTP liveness.
// Use pgx's pool_max_conns and related URL options as the single source of tuning.
func Open(ctx context.Context, url string) (*pgxpool.Pool, error) {
	cfg, err := pgxpool.ParseConfig(url)
	// Driver errors may include the original URL, including its password.
	if strings.TrimSpace(url) == "" || err != nil || cfg.MinConns < 0 || cfg.MinConns > cfg.MaxConns ||
		cfg.MinIdleConns < 0 || cfg.MinIdleConns > cfg.MaxConns || cfg.HealthCheckPeriod <= 0 ||
		cfg.MaxConnLifetime <= 0 || cfg.MaxConnIdleTime <= 0 || cfg.MaxConnLifetimeJitter < 0 {
		return nil, errors.New("invalid DATABASE_URL configuration")
	}
	if cfg.ConnConfig.ConnectTimeout == 0 {
		cfg.ConnConfig.ConnectTimeout = 5 * time.Second
	}
	pool, err := pgxpool.NewWithConfig(ctx, cfg)
	if err != nil {
		return nil, errors.New("cannot initialize database pool")
	}
	return pool, nil
}

// InTx commits only when fn succeeds. Use tx for every query in fn, since
// acquiring another connection can escape the transaction or exhaust the pool.
// Callers decide whether an operation is safe to retry after a commit error.
func InTx(ctx context.Context, pool *pgxpool.Pool, fn func(pgx.Tx) error) (err error) {
	tx, err := pool.Begin(ctx)
	if err != nil {
		return fmt.Errorf("begin transaction: %w", err)
	}
	defer func() {
		// A cancelled request must still release its connection. Rollback also
		// runs during panic unwinding and pgx reports ErrTxClosed after commit.
		cleanup, cancel := context.WithTimeout(context.WithoutCancel(ctx), 5*time.Second)
		defer cancel()
		if e := tx.Rollback(cleanup); e != nil && !errors.Is(e, pgx.ErrTxClosed) {
			err = errors.Join(err, fmt.Errorf("roll back transaction: %w", e))
		}
	}()
	if err = fn(tx); err != nil {
		return err
	}
	if err = ctx.Err(); err != nil {
		return err
	}
	if err = tx.Commit(ctx); err != nil {
		return fmt.Errorf("commit transaction: %w", err)
	}
	return nil
}
