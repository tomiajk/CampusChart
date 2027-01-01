package httpapi

import (
	"log/slog"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"
)

func TestMediaDeadline(t *testing.T) {
	for _, tc := range []struct {
		method, path string
		upload       bool
	}{
		{"POST", "/v1/me/media?kind=fan", true}, {"POST", "/v1/me/artwork", true},
		{"GET", "/v1/me/media", false}, {"POST", "/v1/me/media/other", false}, {"POST", "/v1/auth/signup", false},
	} {
		r := httptest.NewRequest(tc.method, tc.path, nil)
		observe(slog.Default())(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			d, ok := r.Context().Deadline()
			if !ok || (time.Until(d) > 30*time.Second) != tc.upload {
				t.Errorf("unexpected deadline for %s %s: %v", tc.method, tc.path, d)
			}
		})).ServeHTTP(httptest.NewRecorder(), r)
	}
}
