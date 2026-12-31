package app

import (
	"encoding/json"
	"log/slog"
	"net/http/httptest"
	"os"
	"testing"

	"campuscharts/api/internal/badges"
	"campuscharts/api/internal/config"
	"campuscharts/api/internal/modules"
	"github.com/jackc/pgx/v5/pgxpool"
)

func TestIsolation(t *testing.T) {
	if _, err := modules.Parse("badges.typo"); err == nil {
		t.Fatal("accepted unknown feature")
	}
	for _, raw := range []string{"", modules.Awards} {
		enabled, err := modules.Parse(raw)
		if err != nil || enabled[modules.Awards] != (raw != "") {
			t.Fatal("unexpected features")
		}
		r := router(config.Config{Modules: enabled}, nil, slog.New(slog.DiscardHandler))
		for path, status := range map[string]int{"/health/live": 204, "/v1/badges": 404} {
			w := httptest.NewRecorder()
			r.ServeHTTP(w, httptest.NewRequest("GET", path, nil))
			if w.Code != status {
				t.Fatalf("%s returned %d", path, w.Code)
			}
		}
	}
}

// Run against a disposable, migrated database in CI.
func TestCatalogue(t *testing.T) {
	url := os.Getenv("TEST_DATABASE_URL")
	if url == "" {
		t.Skip("TEST_DATABASE_URL not configured")
	}
	pool, err := pgxpool.New(t.Context(), url)
	if err != nil {
		t.Fatal(err)
	}
	defer pool.Close()
	enabled, err := modules.Parse(modules.Catalogue)
	if err != nil || enabled[modules.Awards] {
		t.Fatal("worker should remain disabled")
	}
	w := httptest.NewRecorder()
	router(config.Config{Modules: enabled}, pool, slog.New(slog.DiscardHandler)).ServeHTTP(w, httptest.NewRequest("GET", "/v1/badges", nil))
	var result []badges.Definition
	if w.Code != 200 || json.Unmarshal(w.Body.Bytes(), &result) != nil || len(result) != 70 {
		t.Fatalf("unexpected catalogue %d %s", w.Code, w.Body)
	}
	repeat := 0
	for _, d := range result {
		if d.Repeatable {
			repeat++
		}
	}
	if repeat != 41 {
		t.Fatalf("repeatable definitions: %d", repeat)
	}
}

func TestPublicCapabilities(t *testing.T) {
	// Construct a new router per configuration, matching restart-based rollout.
	pool, err := pgxpool.New(t.Context(), "postgres://localhost:1/unavailable?sslmode=disable")
	if err != nil {
		t.Fatal(err)
	}
	defer pool.Close()
	for _, enabled := range []bool{false, true, false, true} {
		set := modules.Set{modules.Catalogue: enabled, modules.Awards: true}
		handler := router(config.Config{Modules: set}, pool, slog.New(slog.DiscardHandler))
		check := func(path string) *httptest.ResponseRecorder {
			w := httptest.NewRecorder()
			handler.ServeHTTP(w, httptest.NewRequest("GET", path, nil))
			return w
		}
		flags := check("/v1/capabilities")
		want := `{"capabilities":[]}`
		status := 404
		if enabled {
			want = `{"capabilities":["badges.catalogue"]}`
			status = 503
		}
		if flags.Code != 200 || flags.Body.String() != want {
			t.Fatal(flags.Body.String())
		}
		w := check("/v1/badges")
		var body map[string]string
		if w.Code != status || json.Unmarshal(w.Body.Bytes(), &body) != nil || body["request_id"] != w.Header().Get("X-Request-ID") {
			t.Fatal(w.Code, w.Body.String())
		}
		if enabled && body["code"] != "service_unavailable" {
			t.Fatal(body)
		}
		if check("/health/live").Code != 204 {
			t.Fatal("liveness depended on database")
		}
	}
}
