package app

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
	"time"

	"campuscharts/api/internal/config"
	"campuscharts/api/internal/modules"
	"campuscharts/api/migrations"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

// Exercise the assembled router on a fresh database. Migrations run through
// the owner connection, requests through the exact read-only staging grants.
// Cleanup touches only objects created by this test, never the supplied DB.
func TestStagingAcceptance(t *testing.T) {
	url := os.Getenv("TEST_DATABASE_URL")
	if url == "" {
		t.Skip("requires disposable PostgreSQL with CREATEDB and CREATEROLE")
	}
	ctx := t.Context()
	root, err := pgxpool.New(ctx, url)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(root.Close)
	var b [10]byte
	rand.Read(b[:])
	name := "cc_rehearsal_" + hex.EncodeToString(b[:])
	safe := pgx.Identifier{name}.Sanitize()
	create := func(kind, suffix string) {
		t.Helper()
		if _, err := root.Exec(ctx, "CREATE "+kind+" "+safe+suffix); err != nil {
			t.Fatal(err)
		}
		t.Cleanup(func() {
			c, cancel := context.WithTimeout(context.Background(), 10*time.Second)
			defer cancel()
			if _, err := root.Exec(c, "DROP "+kind+" "+safe); err != nil {
				t.Error(err)
			}
		})
	}
	create("ROLE", " NOLOGIN")
	create("DATABASE", "")
	cfg := root.Config()
	cfg.ConnConfig.Database = name
	owner, err := pgxpool.NewWithConfig(ctx, cfg)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(owner.Close)
	sql := func(q string) {
		t.Helper()
		if _, err := owner.Exec(ctx, q); err != nil {
			t.Fatal(err)
		}
	}
	flags := modules.Set{modules.Catalogue: true, modules.ChartCurrent: true, modules.ChartHistory: true}
	handler := func(p *pgxpool.Pool) http.Handler {
		return router(config.Config{Modules: flags}, p, slog.New(slog.DiscardHandler))
	}
	check := func(h http.Handler, path string, want int) {
		t.Helper()
		w := httptest.NewRecorder()
		h.ServeHTTP(w, httptest.NewRequest("GET", path, nil))
		if w.Code != want {
			t.Fatalf("%s: got %d want %d", path, w.Code, want)
		}
		if path == "/v1/charts" && w.Header().Get("Cache-Control") != "public, no-cache, must-revalidate" {
			t.Fatal("chart cache policy")
		}
	}
	h := handler(owner)
	check(h, "/health/live", 204)
	check(h, "/health/ready", 503)
	for range 2 {
		if err := migrations.Apply(ctx, owner, false); err != nil {
			t.Fatal(err)
		}
	}
	check(h, "/health/ready", 204)
	grants, err := os.ReadFile("../../../../infrastructure/public-reader.sql")
	if err != nil {
		t.Fatal(err)
	}
	sql(strings.ReplaceAll(string(grants), "campuscharts_reader", safe))
	cfg.AfterConnect = func(ctx context.Context, c *pgx.Conn) error { _, err := c.Exec(ctx, "SET ROLE "+safe); return err }
	reader, err := pgxpool.NewWithConfig(ctx, cfg)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(reader.Close)
	h = handler(reader)
	for path, status := range map[string]int{"/health/ready": 204, "/v1/badges": 200, "/v1/charts": 200,
		"/v1/charts/00000000-0000-4000-8000-000000000001/editions": 200,
		"/v1/editions/00000000-0000-4000-8000-000000000001":        404, "/v1/staff/roles": 404, "/v1/me/analytics": 404} {
		check(h, path, status)
	}
	for _, q := range []string{"SELECT email FROM identity.account LIMIT 0", "UPDATE cc_meta.migrations SET version=version WHERE false", "SELECT details FROM profiles.artist LIMIT 0"} {
		if _, err := reader.Exec(ctx, q); err == nil {
			t.Fatal("unexpected reader permission", q)
		}
	}
	// A connected database with a divergent release must fail readiness too.
	sql("UPDATE cc_meta.migrations SET sha256=repeat('0',64) WHERE version=1")
	check(h, "/health/ready", 503)
	check(h, "/health/live", 204)
	if err := migrations.Apply(ctx, owner, false); err == nil {
		t.Fatal("migrator accepted divergent history")
	}
}

func BenchmarkPublicHTTP(b *testing.B) {
	url := os.Getenv("TEST_DATABASE_URL")
	if url == "" {
		b.Skip("requires disposable migrated database")
	}
	pool, err := pgxpool.New(b.Context(), url)
	if err != nil {
		b.Fatal(err)
	}
	defer pool.Close()
	h := router(config.Config{Modules: modules.Set{modules.Catalogue: true, modules.ChartCurrent: true}}, pool, slog.New(slog.DiscardHandler))
	for _, path := range []string{"/health/ready", "/v1/charts", "/v1/badges"} {
		b.Run(path, func(b *testing.B) {
			b.ReportAllocs()
			for b.Loop() {
				w := httptest.NewRecorder()
				h.ServeHTTP(w, httptest.NewRequest("GET", path, nil))
				if w.Code != 200 && w.Code != 204 {
					b.Fatal(w.Code)
				}
			}
		})
	}
}
