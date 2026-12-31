package httpapi

import (
	"bytes"
	"context"
	"encoding/json"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

func TestHTTPBoundary(t *testing.T) {
	var logs bytes.Buffer
	router := New(slog.New(slog.NewJSONHandler(&logs, nil)), nil)
	router.Get("/probe/{id}", func(w http.ResponseWriter, r *http.Request) {
		if RequestID(r.Context()) != w.Header().Get("X-Request-ID") {
			t.Error("correlation mismatch")
		}
		panic("secret-payload")
	})
	router.Get("/encoding", func(w http.ResponseWriter, r *http.Request) { JSON(w, r, 200, make(chan int)) })
	seen := map[string]bool{}
	for _, tc := range []struct {
		method, path string
		status       int
		code         string
	}{
		{"GET", "/health/live", 204, ""},
		{"GET", "/v1/capabilities", 200, ""},
		{"GET", "/secret-path", 404, "not_found"},
		{"POST", "/health/live", 405, "method_not_allowed"},
		{"GET", "/probe/secret-value?token=secret-token", 500, "internal_error"},
		{"GET", "/encoding", 500, "internal_error"},
	} {
		logs.Reset()
		req := httptest.NewRequest(tc.method, tc.path, nil)
		req.Header.Set("X-Request-ID", "secret-forged")
		req.Header.Set("Authorization", "Bearer secret-auth")
		w := httptest.NewRecorder()
		router.ServeHTTP(w, req)
		id := w.Header().Get("X-Request-ID")
		if len(id) != 32 || seen[id] || w.Code != tc.status {
			t.Fatalf("%s returned %d id %q", tc.path, w.Code, id)
		}
		seen[id] = true
		if w.Header().Get("Cache-Control") != "no-store" || w.Header().Get("X-Content-Type-Options") != "nosniff" {
			t.Fatal("missing response headers")
		}
		if strings.Contains(logs.String()+w.Body.String(), "secret") || !strings.Contains(logs.String(), id) {
			t.Fatal("unsafe or missing log fields")
		}
		if tc.status == 405 && w.Header().Get("Allow") != "GET" {
			t.Fatal("missing Allow")
		}
		if tc.status == 204 && w.Body.Len() != 0 {
			t.Fatal("liveness body")
		}
		if tc.status == 200 && w.Body.String() != `{"capabilities":[]}` {
			t.Fatal(w.Body.String())
		}
		if tc.code != "" {
			var body map[string]string
			if w.Header().Get("Content-Type") != "application/json" || json.Unmarshal(w.Body.Bytes(), &body) != nil || body["request_id"] != id || body["code"] != tc.code {
				t.Fatal(w.Body.String())
			}
		}
	}
}

func TestReadJSON(t *testing.T) {
	for _, tc := range []struct {
		input, media string
		status       int
	}{
		{`{"name":"ok"}`, "application/json; charset=utf-8", 204},
		{`{"extra":1}`, "application/json", 400},
		{`{}{}`, "application/json", 400},
		{`null`, "application/json", 400},
		{`{`, "application/json", 400},
		{`{}`, "text/plain", 415},
		{`{"name":"too long"}`, "application/json", 413},
	} {
		r := httptest.NewRequest("POST", "/", strings.NewReader(tc.input))
		r.Header.Set("Content-Type", tc.media)
		w := httptest.NewRecorder()
		var data struct{ Name string }
		if ReadJSON(w, r, &data, 16) {
			if data.Name != "ok" {
				t.Fatalf("got %q", data.Name)
			}
			w.WriteHeader(204)
		}
		if w.Code != tc.status {
			t.Fatalf("%s got %d", tc.input, w.Code)
		}
	}
}

func TestLimit(t *testing.T) {
	entered := make(chan struct{}, 1)
	release := make(chan struct{})
	h := Limit(1, http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		entered <- struct{}{}
		<-release
		w.WriteHeader(204)
	}))
	call := func() *httptest.ResponseRecorder {
		w := httptest.NewRecorder()
		h(w, httptest.NewRequest("GET", "/", nil))
		return w
	}
	done := make(chan *httptest.ResponseRecorder, 1)
	go func() { done <- call() }()
	<-entered
	denied := call()
	close(release)
	if denied.Code != 429 || denied.Header().Get("Retry-After") != "1" || (<-done).Code != 204 || call().Code != 204 {
		t.Fatal("slot rejection or release failed")
	}
}

func TestTimeout(t *testing.T) {
	r := New(slog.New(slog.DiscardHandler), nil)
	r.Get("/slow", func(w http.ResponseWriter, r *http.Request) { <-r.Context().Done() })
	ctx, cancel := context.WithTimeout(t.Context(), time.Millisecond)
	defer cancel()
	w := httptest.NewRecorder()
	r.ServeHTTP(w, httptest.NewRequestWithContext(ctx, "GET", "/slow", nil))
	if w.Code != 504 {
		t.Fatal(w.Code)
	}
}

func TestErrorCodes(t *testing.T) {
	for status, code := range map[int]string{401: "unauthenticated", 403: "forbidden", 409: "conflict", 422: "invalid_input", 429: "too_many_requests", 503: "service_unavailable", 504: "request_timeout"} {
		w := httptest.NewRecorder()
		Error(w, httptest.NewRequest("GET", "/", nil), status)
		if w.Code != status || !strings.Contains(w.Body.String(), code) {
			t.Fatal(status, w.Body.String())
		}
	}
}

func TestPanicAfterHeadersAbortsStream(t *testing.T) {
	r := New(slog.New(slog.DiscardHandler), nil)
	r.Get("/partial", func(w http.ResponseWriter, _ *http.Request) {
		_, _ = w.Write([]byte("partial"))
		panic("sensitive")
	})
	w := httptest.NewRecorder()
	defer func() {
		if recover() != http.ErrAbortHandler || w.Body.String() != "partial" {
			t.Fatal("expected aborted stream without second response")
		}
	}()
	r.ServeHTTP(w, httptest.NewRequest("GET", "/partial", nil))
}
