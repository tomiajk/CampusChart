// Package httpapi owns transport conventions shared by all HTTP features.
// The application registers feature handlers to avoid importing their packages here.
package httpapi

import (
	"log/slog"
	"net/http"

	"github.com/go-chi/chi/v5"
)

// New installs process routes before the application adds enabled features.
// Public names are selected at startup. An empty list must encode as [].
func New(log *slog.Logger, public []string) *chi.Mux {
	r := chi.NewRouter()
	r.Use(observe(log))
	r.NotFound(func(w http.ResponseWriter, r *http.Request) { Error(w, r, http.StatusNotFound) })
	r.MethodNotAllowed(func(w http.ResponseWriter, req *http.Request) {
		// Derive Allow from registered routes so disabled features stay hidden.
		for _, method := range []string{"GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"} {
			if r.Match(chi.NewRouteContext(), method, req.URL.Path) {
				w.Header().Add("Allow", method)
			}
		}
		if w.Header().Get("Allow") == "" {
			Error(w, req, http.StatusNotFound)
			return
		}
		Error(w, req, http.StatusMethodNotAllowed)
	})
	r.Get("/health/live", func(w http.ResponseWriter, _ *http.Request) { w.WriteHeader(http.StatusNoContent) })
	names := append([]string{}, public...)
	r.Get("/v1/capabilities", func(w http.ResponseWriter, r *http.Request) {
		JSON(w, r, http.StatusOK, map[string][]string{"capabilities": names})
	})
	return r
}
