// Package config reads a snapshot of process settings before resources open.
package config

import (
	"errors"
	"log/slog"
	"net"
	"net/url"
	"strconv"
	"strings"
	"time"

	"campuscharts/api/internal/modules"
	"campuscharts/api/internal/platform/storage"
)

// Role selects the settings relevant to an executable.
type Role string

const (
	Server Role = "server"
	Worker Role = "worker"
)

// NoticeSink is the isolated staging mail gateway. Never reuse OTP secrets.
type NoticeSink struct{ URL, Token string }

// Config is read-only after startup. DatabaseURL can contain credentials,
// so never log the configuration as a whole.
type Config struct {
	StaffEnvironment string
	NoticeSink       NoticeSink
	Identity         Identity
	Providers        Providers
	Storage          storage.R2
	Modules          modules.Set
	DatabaseURL      string
	LogLevel         slog.Level
	Listen           string
	ShutdownTimeout  time.Duration
	WorkerTimeout    time.Duration
}

// Load accepts os.Getenv in production and a map lookup in tests.
// Ignore unrelated settings so each executable can start independently.
func Load(role Role, getenv func(string) string) (Config, error) {
	var c Config
	enabled, err := modules.Parse(getenv("CC_MODULES"))
	if err != nil {
		return c, errors.New("CC_MODULES contains an unknown capability")
	}
	c.Modules = enabled
	switch strings.ToLower(getenv("CC_LOG_LEVEL")) {
	case "", "info":
		c.LogLevel = slog.LevelInfo
	case "debug":
		c.LogLevel = slog.LevelDebug
	case "warn":
		c.LogLevel = slog.LevelWarn
	case "error":
		c.LogLevel = slog.LevelError
	default:
		return c, errors.New("CC_LOG_LEVEL must be debug, info, warn or error")
	}

	var needsDB bool
	switch role {
	case Server:
		if enabled[modules.StaffAccess] {
			c.StaffEnvironment = getenv("CC_STAFF_ENVIRONMENT")
			if c.StaffEnvironment != "staging" && c.StaffEnvironment != "production" {
				return c, errors.New("staff.access requires CC_STAFF_ENVIRONMENT staging or production")
			}
		}
		needsDB = enabled.ServerDatabase()
		c.Listen = getenv("CC_LISTEN")
		if c.Listen == "" {
			c.Listen = "127.0.0.1:8080"
		}
		_, port, err := net.SplitHostPort(c.Listen)
		if err != nil {
			return c, errors.New("CC_LISTEN must be host:port")
		}
		if _, err := strconv.ParseUint(port, 10, 16); err != nil {
			return c, errors.New("CC_LISTEN requires a numeric port from 0 to 65535")
		}
		c.ShutdownTimeout, err = duration(getenv("CC_SHUTDOWN_TIMEOUT"), 10*time.Second)
		if err != nil {
			return c, errors.New("CC_SHUTDOWN_TIMEOUT must be a positive duration")
		}
	case Worker:
		if enabled[modules.StaffOps] {
			c.StaffEnvironment = getenv("CC_STAFF_ENVIRONMENT")
			if c.StaffEnvironment != "staging" && c.StaffEnvironment != "production" {
				return c, errors.New("staff.operations requires CC_STAFF_ENVIRONMENT staging or production")
			}
		}
		if enabled[modules.NoticeEmail] {
			c.NoticeSink = NoticeSink{getenv("CC_NOTIFICATION_SINK_URL"), getenv("CC_NOTIFICATION_SINK_TOKEN")}
			if !https(c.NoticeSink.URL) || strings.TrimSpace(c.NoticeSink.Token) == "" {
				return c, errors.New("notifications.email requires HTTPS CC_NOTIFICATION_SINK_URL and CC_NOTIFICATION_SINK_TOKEN")
			}
		}
		needsDB = enabled.WorkerDatabase()
		if !needsDB {
			return c, nil
		}
		c.WorkerTimeout, err = duration(getenv("CC_WORKER_TIMEOUT"), 30*time.Second)
		if err != nil {
			return c, errors.New("CC_WORKER_TIMEOUT must be a positive duration")
		}
	default:
		return c, errors.New("unknown application role")
	}
	if mode := getenv("CC_DEMO"); mode != "" {
		if mode != "synthetic" || getenv("CC_STAFF_ENVIRONMENT") != "staging" || c.StaffEnvironment != "staging" || enabled[modules.Email] || enabled[modules.Google] || enabled[modules.Phone] || enabled[modules.Recovery] || enabled[modules.Delivery] || enabled[modules.Connections] || role == Server && !enabled[modules.Sessions] {
			return c, errors.New("synthetic sessions require isolated staging without external identity")
		}
		c.Identity.Demo = true
	}
	if err := c.loadProviders(role, getenv); err != nil {
		return c, err
	}
	if err := c.loadIdentity(role, getenv); err != nil {
		return c, err
	}
	if !c.Identity.Demo && (enabled[modules.Artwork] || enabled[modules.Media] && (role == Server || enabled[modules.Cleanup])) {
		c.Storage = storage.R2{Bucket: getenv("CC_R2_BUCKET_URL"), Access: getenv("CC_R2_ACCESS_KEY"), Secret: getenv("CC_R2_SECRET_KEY")}
		u, e := url.Parse(c.Storage.Bucket)
		if e != nil || !https(c.Storage.Bucket) || !strings.HasSuffix(u.Hostname(), ".r2.cloudflarestorage.com") || len(u.Path) < 2 || strings.Contains(u.Path[1:], "/") || c.Storage.Access == "" || c.Storage.Secret == "" {
			return c, errors.New("media requires an HTTPS R2 bucket URL and credentials")
		}
	}
	if needsDB {
		c.DatabaseURL = getenv("DATABASE_URL")
		if strings.TrimSpace(c.DatabaseURL) == "" {
			return c, errors.New("DATABASE_URL required for enabled capability")
		}
	}
	return c, nil
}

func duration(raw string, fallback time.Duration) (time.Duration, error) {
	if raw == "" {
		return fallback, nil
	}
	d, err := time.ParseDuration(raw)
	if err != nil || d <= 0 {
		return 0, errors.New("invalid duration")
	}
	return d, nil
}
