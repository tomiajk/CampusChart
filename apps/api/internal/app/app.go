// Package app assembles dependencies and owns their lifetime in each executable.
package app

import (
	"context"
	"os"
	"os/signal"
	"syscall"

	"campuscharts/api/internal/config"
	"campuscharts/api/internal/platform/logging"
)

// Run returns an exit status so cleanup runs before main calls os.Exit.
// Calling log.Fatal inside a service would bypass every deferred cleanup.
func Run(role config.Role) int {
	cfg, err := config.Load(role, os.Getenv)
	log := logging.New(os.Stderr, string(role), cfg.LogLevel)
	if err != nil {
		log.Error("invalid configuration", "error", err)
		return 1
	}
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	if role == config.Server {
		err = runServer(ctx, cfg, log)
	} else {
		err = runWorker(ctx, cfg, log)
	}
	if err != nil {
		log.Error("process failed", "error", err)
		return 1
	}
	log.Info("process stopped")
	return 0
}
