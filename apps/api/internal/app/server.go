package app

import (
	"context"
	"errors"
	"log/slog"
	"net"
	"net/http"
	"time"

	"campuscharts/api/internal/analytics"
	"campuscharts/api/internal/badges"
	"campuscharts/api/internal/charts"
	"campuscharts/api/internal/config"
	"campuscharts/api/internal/discovery"
	"campuscharts/api/internal/engagement"
	"campuscharts/api/internal/httpapi"
	"campuscharts/api/internal/identity"
	"campuscharts/api/internal/integrations"
	"campuscharts/api/internal/membership"
	"campuscharts/api/internal/moderation"
	"campuscharts/api/internal/modules"
	"campuscharts/api/internal/music"
	"campuscharts/api/internal/notifications"
	"campuscharts/api/internal/platform/database"
	"campuscharts/api/internal/profiles"
	"campuscharts/api/internal/ranking"
	"campuscharts/api/internal/staff"
	"github.com/jackc/pgx/v5/pgxpool"
)

func runServer(ctx context.Context, cfg config.Config, log *slog.Logger) error {
	var db *pgxpool.Pool
	if cfg.Modules.ServerDatabase() {
		pool, err := database.Open(ctx, cfg.DatabaseURL)
		if err != nil {
			return err
		}
		db = pool
		// Handlers may still need the pool during shutdown. Close it after serve returns.
		defer db.Close()
	}
	if cfg.Modules[modules.StaffAccess] {
		if err := staff.Observe(ctx, db, cfg.StaffEnvironment, cfg.Modules); err != nil {
			return errors.New("staff configuration history unavailable")
		}
	}
	server := &http.Server{
		Handler:           router(cfg, db, log),
		ReadTimeout:       8 * time.Second,
		ReadHeaderTimeout: 5 * time.Second,
		WriteTimeout:      10 * time.Second,
		IdleTimeout:       60 * time.Second,
		ErrorLog:          slog.NewLogLogger(log.Handler(), slog.LevelError),
	}
	listener, err := net.Listen("tcp", cfg.Listen)
	if err != nil {
		return errors.New("cannot bind CC_LISTEN address")
	}
	if cfg.Modules[modules.Collect] {
		watch, stop := context.WithCancel(ctx)
		defer stop()
		go analytics.Monitor(watch, db, cfg.Modules, log)
	}
	// Storage failures must leave sign-in and unrelated endpoints available.
	// Check once per process, independently of frequent platform readiness polls.
	if !cfg.Identity.Demo && (cfg.Modules[modules.Artwork] || cfg.Modules[modules.Media]) {
		go func() {
			if err := cfg.Storage.CheckBucket(ctx); err != nil {
				log.Warn("R2 bucket access check failed")
				return
			}
			log.Info("R2 bucket access confirmed")
		}()
	}
	log.Info("listening", "address", listener.Addr().String())
	return serve(ctx, server, listener, cfg.ShutdownTimeout)
}

// serve waits for a listener failure or a shutdown signal. The buffered
// channel lets Serve report its result even while Shutdown waits for handlers.
func serve(ctx context.Context, server *http.Server, listener net.Listener, grace time.Duration) error {
	done := make(chan error, 1)
	go func() { done <- server.Serve(listener) }()
	select {
	case err := <-done:
		return err
	case <-ctx.Done():
		// The signal context is already cancelled. A fresh deadline gives active
		// requests time to finish while Shutdown stops accepting new connections.
		drain, cancel := context.WithTimeout(context.Background(), grace)
		defer cancel()
		if err := server.Shutdown(drain); err != nil {
			_ = server.Close()
			<-done
			return err
		}
		err := <-done
		if errors.Is(err, http.ErrServerClosed) {
			return nil
		}
		return err
	}
}

func router(cfg config.Config, db *pgxpool.Pool, log *slog.Logger) http.Handler {
	enabled := cfg.Modules
	capabilities := enabled.Public()
	if cfg.Identity.Demo {
		capabilities = append(capabilities, "identity.demo")
		cfg.Storage.Demo = db
	}
	r := httpapi.New(log, capabilities)
	r.Get("/health/ready", readiness(enabled.ServerDatabase(), db, cfg.StaffEnvironment))
	var guard identity.Guard
	if enabled.Identity() {
		guard = staff.Register(r, identity.Protect(db, cfg.Identity), enabled, cfg.StaffEnvironment)
		profiles.Register(r, db, guard, enabled, cfg.Storage)
		identity.Register(r, db, cfg.Identity, enabled)
	}
	ranking.Register(r, guard, enabled)
	charts.Register(r, db, guard, enabled)
	discovery.Register(r, db, guard, enabled)
	badges.Register(r, db, guard, enabled)
	notifications.Register(r, guard, enabled)
	analytics.Register(r, guard, enabled)
	moderation.Register(r, db, guard, enabled, cfg.Identity.Key)
	engagement.Register(r, db, guard, enabled, cfg.Storage)
	integrations.Register(r, db, guard, enabled, cfg.Providers, integrations.NewYouTube(cfg.Providers))
	music.Register(r, db, guard, enabled, cfg.Storage)
	membership.Register(r, db, guard, enabled)
	if enabled[modules.Catalogue] {
		// Each catalogue request uses one connection. Leave process routes
		// available even when all catalogue slots are in use.
		r.Get("/v1/badges", httpapi.Limit(int(db.Config().MaxConns), badges.Catalogue(db)))
	}
	return r
}
