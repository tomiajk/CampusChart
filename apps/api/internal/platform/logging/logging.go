// Package logging builds process-local loggers without changing Go's global logger.
package logging

import (
	"io"
	"log/slog"
)

// New tags every JSON record so combined server and worker logs remain distinguishable.
func New(out io.Writer, role string, level slog.Level) *slog.Logger {
	return slog.New(slog.NewJSONHandler(out, &slog.HandlerOptions{Level: level})).With("component", role)
}
