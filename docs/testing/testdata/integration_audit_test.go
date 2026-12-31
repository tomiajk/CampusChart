// This test joins package app only through the documentation check's Go overlay.
package app

import (
	"log/slog"
	"net/http"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"

	"campuscharts/api/internal/config"
	"campuscharts/api/internal/modules"
	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5/pgxpool"
	"gopkg.in/yaml.v3"
)

func TestIntegrationAudit(t *testing.T) {
	const root = "../../../../"
	read := func(path string) string {
		b, err := os.ReadFile(root + path)
		if err != nil {
			t.Fatal(err)
		}
		return string(b)
	}
	audit := read("docs/testing/phase-19-1.md")
	pages, err := filepath.Glob(root + "apps/web/src/app/page.tsx")
	if err != nil || len(pages) != 1 {
		t.Fatal("missing web root")
	}
	appDir := root + "apps/web/src/app"
	count := 0
	err = filepath.WalkDir(appDir, func(path string, d os.DirEntry, err error) error {
		if err != nil {
			return err
		}
		if d.Name() != "page.tsx" {
			return nil
		}
		rel, err := filepath.Rel(appDir, path)
		if err != nil {
			return err
		}
		route := strings.TrimSuffix("/"+filepath.ToSlash(rel), "page.tsx")
		if route != "/" {
			route = strings.TrimSuffix(route, "/")
		}
		if !strings.Contains(audit, "`"+route+"`") {
			t.Errorf("unmapped page %s", route)
		}
		count++
		return nil
	})
	if err != nil {
		t.Fatal(err)
	}

	var spec struct {
		Paths map[string]map[string]operationSpec
	}
	if err := yaml.Unmarshal([]byte(read("contracts/openapi.yaml")), &spec); err != nil {
		t.Fatal(err)
	}
	db, err := pgxpool.New(t.Context(), "postgres://localhost:1/unavailable?sslmode=disable")
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	// Construct routes without dispatching requests or starting workers.
	routes := func(flags modules.Set) map[string]bool {
		out := map[string]bool{}
		r := router(config.Config{Modules: flags}, db, slog.New(slog.DiscardHandler))
		err := chi.Walk(r.(chi.Routes), func(m, p string, _ http.Handler, _ ...func(http.Handler) http.Handler) error {
			out[m+" "+p] = true
			return nil
		})
		if err != nil {
			t.Fatal(err)
		}
		return out
	}
	all, err := modules.Parse(strings.Join(modules.Known(), ","))
	if err != nil {
		t.Fatal(err)
	}
	full, base := routes(all), routes(modules.Set{})
	public := all.Public()
	names := map[string]bool{}
	groups := map[string][]string{}
	solo, without := map[string]map[string]bool{}, map[string]map[string]bool{}
	for f := range all {
		names[f] = true
	}
	for f := range names {
		solo[f] = routes(modules.Set{f: true})
		delete(all, f)
		without[f] = routes(all)
		all[f] = true
	}
	yes := func(b bool) string {
		if b {
			return "yes"
		}
		return "–"
	}
	operations := map[string][]string{}
	for _, line := range strings.Split(read("docs/testing/phase-19-1-api.md"), "\n") {
		if !strings.HasPrefix(line, "| ") {
			continue
		}
		cols := strings.Split(strings.Trim(strings.TrimSpace(line), "| "), " | ")
		switch len(cols) {
		case 2:
			if cols[0] != "Group" {
				groups[cols[0]] = strings.Split(cols[1], ", ")
			}
		case 4:
			if cols[0] == "CC_MODULES" {
				continue
			}
			f := strings.Trim(cols[0], "`")
			one := modules.Set{f: true}
			if !names[f] || cols[1] != yes(slices.Contains(public, f)) || cols[2] != yes(one.Identity()) || cols[3] != yes(one.WorkerDatabase()) {
				t.Errorf("switch mismatch %s", f)
			}
			delete(names, f)
		case 8:
			if cols[0] == "ID" {
				continue
			}
			key := strings.Trim(cols[1], "`")
			if !full[key] || operations[key] != nil {
				t.Errorf("unexpected or duplicate %s", key)
			}
			operations[key] = cols
		default:
			t.Errorf("invalid table row %s", line)
		}
	}
	if len(names) > 0 {
		t.Errorf("missing switches %v", names)
	}
	groups["Identity"] = nil
	for f := range all {
		if (modules.Set{f: true}).Identity() {
			groups["Identity"] = append(groups["Identity"], f)
		}
	}
	groups["Disconnect"] = append(slices.Clone(groups["Identity"]), modules.Analytics)
	for key := range full {
		row := operations[key]
		if row == nil {
			t.Errorf("missing %s", key)
			continue
		}
		method, path, _ := strings.Cut(key, " ")
		op := spec.Paths[path][strings.ToLower(method)]
		if row[3] != op.OperationID {
			t.Errorf("operation ID mismatch %s: register %q, contract %q", key, row[3], op.OperationID)
		}
		var alternatives []string
		for _, scheme := range op.Security {
			var codes []string
			for _, pair := range [][2]string{{"Access", "A"}, {"StaffSession", "S"}, {"GoogleState", "G"}, {"Refresh", "R"}} {
				if _, ok := scheme[pair[0]]; ok {
					codes = append(codes, pair[1])
				}
			}
			if len(codes) != len(scheme) {
				t.Errorf("unknown cookie scheme %s", key)
			}
			if len(codes) == 0 {
				codes = []string{"–"}
			}
			alternatives = append(alternatives, strings.Join(codes, "+"))
		}
		if len(alternatives) == 0 {
			alternatives = []string{"–"}
		}
		if strings.Join(alternatives, "/") != row[4] {
			t.Errorf("cookie mismatch %s", key)
		}
		gate := row[5]
		if base[key] != (gate == "Always") {
			t.Errorf("baseline mismatch %s", key)
		}
		if base[key] {
			continue
		}
		// A disjunction can disappear under no single deletion. Test each
		// individual flag too, then try conjunctions without unrelated flags.
		any, group := groups[gate]
		required := strings.Split(gate, " + ")
		if !group {
			flags, err := modules.Parse(strings.Join(required, ","))
			if err != nil || !routes(flags)[key] {
				t.Errorf("insufficient flags %s %s", key, gate)
			}
		}
		for f := range all {
			expected := slices.Contains(any, f) || (!group && len(required) == 1 && required[0] == f)
			if solo[f][key] != expected || (!without[f][key]) != (!group && slices.Contains(required, f)) {
				t.Errorf("gate mismatch %s %s", key, f)
			}
		}
	}
	t.Logf("%d web pages, %d operations, %d paths, %d switches, %d public", count, len(full), len(spec.Paths), len(all), len(public))
}
