package app

import (
	"log/slog"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"

	"campuscharts/api/internal/config"
	"campuscharts/api/internal/modules"
	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"gopkg.in/yaml.v3"
)

type operationSpec struct {
	OperationID string `yaml:"operationId"`
	Security    []map[string][]string
	Parameters  []struct {
		Ref string `yaml:"$ref"`
	}
	Responses map[string]any
}

// Assemble all capabilities without credentials or network access. Walking
// Chi catches both undocumented handlers and stale paths left in OpenAPI.
func TestContract(t *testing.T) {
	var spec struct {
		Paths map[string]map[string]operationSpec
	}
	raw, err := os.ReadFile("../../../../contracts/openapi.yaml")
	if err != nil {
		t.Fatal(err)
	}
	if err = yaml.Unmarshal(raw, &spec); err != nil {
		t.Fatal(err)
	}
	flags, err := modules.Parse(strings.Join(modules.Known(), ","))
	if err != nil {
		t.Fatal(err)
	}
	db, err := pgxpool.New(t.Context(), "postgres://localhost:1/unavailable?sslmode=disable")
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	h := router(config.Config{Modules: flags, Identity: config.Identity{Demo: true}}, db, slog.New(slog.DiscardHandler))
	ids := map[string]bool{}
	err = chi.Walk(h.(chi.Routes), func(method, path string, _ http.Handler, _ ...func(http.Handler) http.Handler) error {
		key := strings.ToLower(method)
		op, ok := spec.Paths[path][key]
		if !ok {
			t.Errorf("undocumented %s %s", method, path)
			return nil
		}
		delete(spec.Paths[path], key)
		if op.OperationID == "" || ids[op.OperationID] {
			t.Errorf("missing or duplicate operationId %q for %s %s", op.OperationID, method, path)
		}
		ids[op.OperationID] = true
		refs := map[string]bool{}
		for _, p := range op.Parameters {
			refs[strings.TrimPrefix(p.Ref, "#/components/parameters/")] = true
		}
		if method != "GET" && !refs["Mutation"] {
			t.Errorf("missing Mutation parameter %s %s", method, path)
		}
		if len(op.Responses) == 0 {
			t.Errorf("missing responses %s %s", method, path)
		}
		if strings.HasPrefix(path, "/v1/staff/") || strings.HasPrefix(path, "/v1/admin/") {
			for _, auth := range op.Security {
				_, account := auth["Access"]
				_, staff := auth["StaffSession"]
				if !account || !staff && !(path == "/v1/staff/session" && method == "POST" || path == "/v1/staff/invitations/{id}/accept") {
					t.Errorf("invalid security %s %s", method, path)
				}
			}
			if len(op.Security) == 0 {
				t.Errorf("public staff operation %s", path)
			}
			if method != "GET" && path != "/v1/staff/session" && !refs["StaffReason"] {
				t.Errorf("missing mutation headers %s %s", method, path)
			}
		}
		return nil
	})
	if err != nil {
		t.Fatal(err)
	}
	for path, ops := range spec.Paths {
		for method := range ops {
			t.Errorf("unregistered %s %s", method, path)
		}
	}
}

func TestReadinessIsolation(t *testing.T) {
	db, err := pgxpool.New(t.Context(), "postgres://localhost:1/unavailable?sslmode=disable")
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	for _, enabled := range []bool{false, true} {
		h := router(config.Config{Modules: modules.Set{modules.Catalogue: enabled}}, db, slog.New(slog.DiscardHandler))
		for _, path := range []string{"/health/live", "/health/ready"} {
			w := httptest.NewRecorder()
			h.ServeHTTP(w, httptest.NewRequest("GET", path, nil))
			want := 204
			if enabled && path == "/health/ready" {
				want = 503
			}
			if w.Code != want || w.Header().Get("Cache-Control") != "no-store" || w.Header().Get("X-Request-ID") == "" || strings.Contains(w.Body.String(), "postgres") {
				t.Fatal(path, w.Code, w.Body.String())
			}
		}
	}
}

func TestGuestReportWriteGuard(t *testing.T) {
	db, err := pgxpool.New(t.Context(), "postgres://localhost:1/unavailable?sslmode=disable")
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	for _, tc := range []struct {
		name         string
		enabled      bool
		marker, site string
		want         int
	}{
		{"disabled", false, "1", "same-origin", 404},
		{"absent", true, "", "same-origin", 403},
		{"invalid", true, "0", "same-origin", 403},
		{"cross-site", true, "1", "cross-site", 403},
		{"marked malformed body", true, "1", "same-origin", 400},
	} {
		t.Run(tc.name, func(t *testing.T) {
			h := router(config.Config{Modules: modules.Set{modules.CaseReports: tc.enabled}}, db, slog.New(slog.DiscardHandler))
			r := httptest.NewRequest("POST", "/v1/reports/guest", strings.NewReader("{"))
			r.Header.Set("Content-Type", "application/json")
			if tc.marker != "" {
				r.Header.Set("X-CC-Request", tc.marker)
			}
			r.Header.Set("Sec-Fetch-Site", tc.site)
			w := httptest.NewRecorder()
			h.ServeHTTP(w, r)
			id := w.Header().Get("X-Request-ID")
			if w.Code != tc.want || len(id) != 32 || !strings.Contains(w.Body.String(), id) || w.Header().Get("Cache-Control") != "no-store" {
				t.Fatalf("status %d body %s", w.Code, w.Body.String())
			}
		})
	}
}
