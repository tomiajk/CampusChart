package httpapi

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"log/slog"
	"net/http"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/go-chi/chi/v5/middleware"
)

// A private key type avoids collisions with context values set by other packages.
type requestIDKey struct{}

// RequestID returns the server-generated correlation ID for this request.
func RequestID(ctx context.Context) string {
	id, _ := ctx.Value(requestIDKey{}).(string)
	return id
}

func observe(log *slog.Logger) func(http.Handler) http.Handler {
	return func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			start := time.Now()
			// Do not let callers impersonate another request in operational logs.
			var raw [16]byte
			rand.Read(raw[:])
			id := hex.EncodeToString(raw[:])
			// Reserve two seconds before the server write timeout for encoding
			// and delivery. Handlers must pass this context through blocking calls.
			budget := 8 * time.Second
			// Uploads include image processing and up to six object writes.
			// Adjust socket deadlines before wrapping the response writer.
			if r.Method == http.MethodPost && (r.URL.Path == "/v1/me/media" || r.URL.Path == "/v1/me/artwork") {
				budget = time.Minute
				controller := http.NewResponseController(w)
				_ = controller.SetReadDeadline(start.Add(30 * time.Second))
				_ = controller.SetWriteDeadline(start.Add(budget + 2*time.Second))
			}
			ctx, cancel := context.WithTimeout(r.Context(), budget)
			defer cancel()
			r = r.WithContext(context.WithValue(ctx, requestIDKey{}, id))
			w.Header().Set("X-Request-ID", id)
			w.Header().Set("X-Content-Type-Options", "nosniff")
			w.Header().Set("Cache-Control", "no-store")
			// Deferred functions run last-in, first-out. Register logging before
			// recovery so a recovered panic is recorded with its final 500 status.
			out := middleware.NewWrapResponseWriter(w, r.ProtoMajor)
			defer func() {
				// Log the matched template only. Raw URLs, query strings and panic
				// payloads can contain personal data or credentials.
				route := chi.RouteContext(r.Context()).RoutePattern()
				if route == "" {
					route = "unmatched"
				}
				status := out.Status()
				if status == 0 {
					status = http.StatusOK
				}
				log.Info("http request", "request_id", id, "method", r.Method, "route", route, "status", status, "duration_ms", time.Since(start).Milliseconds())
			}()
			defer func() {
				if v := recover(); v != nil {
					if v == http.ErrAbortHandler {
						panic(v)
					}
					log.Error("handler panic", "request_id", id)
					// A second JSON document would corrupt an already started response.
					// Ask net/http to close the stream without logging the panic payload.
					if out.Status() != 0 {
						panic(http.ErrAbortHandler)
					}
					Error(out, r, http.StatusInternalServerError)
				}
			}()
			next.ServeHTTP(out, r)
			if out.Status() == 0 && ctx.Err() == context.DeadlineExceeded {
				Error(out, r, http.StatusGatewayTimeout)
			}
		})
	}
}

// Limit bounds concurrent operations on one resource. Reject excess work
// immediately instead of building an unbounded queue of waiting requests.
func Limit(max int, next http.Handler) http.HandlerFunc {
	// Each empty struct occupies a slot until the handler returns. The
	// deferred receive releases the slot even when a handler panics.
	slots := make(chan struct{}, max)
	return func(w http.ResponseWriter, r *http.Request) {
		select {
		case slots <- struct{}{}:
			defer func() { <-slots }()
			next.ServeHTTP(w, r)
		default:
			w.Header().Set("Retry-After", "1")
			Error(w, r, http.StatusTooManyRequests)
		}
	}
}

// SafeRequest checks the browser write marker and rejects cross-site writes.
// This applies before decoding even when a route accepts anonymous requests.
func SafeRequest(r *http.Request) bool {
	return r.Method == http.MethodGet || r.Header.Get("X-CC-Request") == "1" && r.Header.Get("Sec-Fetch-Site") != "cross-site"
}
