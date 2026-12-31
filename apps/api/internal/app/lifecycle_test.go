package app

import (
	"context"
	"errors"
	"log/slog"
	"net"
	"net/http"
	"testing"
	"time"

	"campuscharts/api/internal/config"
	"campuscharts/api/internal/platform/database"
)

// Use a real loopback connection because a recorder cannot exercise Shutdown.
// Synchronize on handler entry and listener closure instead of guessing with sleeps.
func TestShutdown(t *testing.T) {
	for _, force := range []bool{false, true} {
		name, grace := "drain", 3*time.Second
		if force {
			name, grace = "deadline", 25*time.Millisecond
		}
		t.Run(name, func(t *testing.T) {
			ctx, cancel := context.WithCancel(t.Context())
			defer cancel()
			listener, err := net.Listen("tcp", "127.0.0.1:0")
			if err != nil {
				t.Fatal(err)
			}
			defer listener.Close()
			started, release, stopping := make(chan struct{}), make(chan struct{}), make(chan struct{})
			srv := &http.Server{Handler: http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				close(started)
				select {
				case <-release:
					w.WriteHeader(http.StatusNoContent)
				case <-r.Context().Done():
				}
			})}
			srv.RegisterOnShutdown(func() { close(stopping) })
			defer srv.Close()
			done := make(chan error, 1)
			go func() { done <- serve(ctx, srv, listener, grace) }()
			result := make(chan int, 1)
			go func() {
				client := http.Client{Timeout: 5 * time.Second}
				resp, err := client.Get("http://" + listener.Addr().String())
				if err != nil {
					result <- 0
					return
				}
				defer resp.Body.Close()
				result <- resp.StatusCode
			}()
			timeout := time.After(6 * time.Second)
			select {
			case <-started:
			case <-timeout:
				t.Fatal("request never started")
			}
			cancel()
			select {
			case <-stopping:
			case <-timeout:
				t.Fatal("shutdown never started")
			}
			if !force {
				close(release)
			}
			select {
			case err := <-done:
				if force && !errors.Is(err, context.DeadlineExceeded) || !force && err != nil {
					t.Fatalf("unexpected shutdown result: %v", err)
				}
			case <-timeout:
				t.Fatal("shutdown blocked")
			}
			select {
			case status := <-result:
				if force && status != 0 || !force && status != 204 {
					t.Fatalf("unexpected response: %d", status)
				}
			case <-timeout:
				t.Fatal("client blocked")
			}
		})
	}
}

func TestWorkerDisabled(t *testing.T) {
	if err := runWorker(t.Context(), config.Config{DatabaseURL: "invalid"}, slog.New(slog.DiscardHandler)); err != nil {
		t.Fatal(err)
	}
}

func TestPoolErrorDoesNotExposeCredentials(t *testing.T) {
	_, err := database.Open(t.Context(), "postgres://user:secret@localhost:bad/db")
	if err == nil || err.Error() != "invalid DATABASE_URL configuration" {
		t.Fatal("expected sanitized configuration error")
	}
}

func TestWorkerCancellation(t *testing.T) {
	cfg, err := config.Load(config.Worker, func(k string) string {
		return map[string]string{"CC_MODULES": "badges.awards", "DATABASE_URL": "postgres://localhost:1/example?sslmode=disable"}[k]
	})
	if err != nil {
		t.Fatal(err)
	}
	ctx, cancel := context.WithCancel(t.Context())
	cancel()
	if err := runWorker(ctx, cfg, slog.New(slog.DiscardHandler)); !errors.Is(err, context.Canceled) {
		t.Fatalf("expected cancellation, got %v", err)
	}
}
