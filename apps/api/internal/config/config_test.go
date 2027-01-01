// Package config tests use isolated maps so process credentials are never needed.
package config

import (
	"log/slog"
	"strings"
	"testing"
	"time"
)

func TestLoad(t *testing.T) {
	for _, tc := range []struct {
		name      string
		role      Role
		env       map[string]string
		wantError string
	}{
		{"incomplete sync worker", Worker, map[string]string{"CC_MODULES": "integrations.sync"}, "require integrations.analytics"},
		{"unknown switch", Server, map[string]string{"CC_MODULES": "badges.typo"}, "CC_MODULES"},
		{"invalid level", Worker, map[string]string{"CC_LOG_LEVEL": "silent"}, "CC_LOG_LEVEL"},
		{"bad port", Server, map[string]string{"CC_LISTEN": ":65536"}, "CC_LISTEN"},
		{"missing port", Server, map[string]string{"CC_LISTEN": "localhost"}, "CC_LISTEN"},
		{"zero grace", Server, map[string]string{"CC_SHUTDOWN_TIMEOUT": "0s"}, "CC_SHUTDOWN_TIMEOUT"},
		{"missing catalogue database", Server, map[string]string{"CC_MODULES": "badges.catalogue"}, "DATABASE_URL"},
		{"missing awards database", Worker, map[string]string{"CC_MODULES": "badges.awards"}, "DATABASE_URL"},
		{"invalid batch deadline", Worker, map[string]string{"CC_MODULES": "badges.awards", "CC_WORKER_TIMEOUT": "-1s"}, "CC_WORKER_TIMEOUT"},
		{"worker ignores server settings", Worker, map[string]string{"CC_MODULES": "badges.catalogue", "CC_LISTEN": "bad", "CC_WORKER_TIMEOUT": "invalid"}, ""},
		{"server ignores worker settings", Server, map[string]string{"CC_MODULES": "badges.awards", "CC_WORKER_TIMEOUT": "invalid"}, ""},
	} {
		t.Run(tc.name, func(t *testing.T) {
			_, err := Load(tc.role, func(key string) string {
				if key == "DATABASE_URL" && tc.wantError == "" {
					t.Fatal("read unused credentials")
				}
				return tc.env[key]
			})
			if tc.wantError == "" {
				if err != nil {
					t.Fatal(err)
				}
				return
			}
			if err == nil || !strings.Contains(err.Error(), tc.wantError) {
				t.Fatalf("expected %s error, got %v", tc.wantError, err)
			}
		})
	}
}

func TestDefaultsAndOverrides(t *testing.T) {
	env := map[string]string{}
	get := func(k string) string { return env[k] }
	s, err := Load(Server, get)
	if err != nil || s.Listen != "127.0.0.1:8080" || s.ShutdownTimeout != 10*time.Second || s.LogLevel != slog.LevelInfo {
		t.Fatal("unexpected server defaults", err)
	}
	env["CC_MODULES"] = "badges.awards,badges.catalogue"
	env["DATABASE_URL"] = "example"
	w, err := Load(Worker, get)
	if err != nil || w.WorkerTimeout != 30*time.Second {
		t.Fatal("unexpected worker defaults", err)
	}
	env["CC_LOG_LEVEL"] = "DEBUG"
	env["CC_SHUTDOWN_TIMEOUT"] = "250ms"
	env["CC_LISTEN"] = "[::1]:0"
	s, err = Load(Server, get)
	if err != nil || s.LogLevel != slog.LevelDebug || s.ShutdownTimeout != 250*time.Millisecond || s.Listen != env["CC_LISTEN"] || s.DatabaseURL != "example" {
		t.Fatal("server overrides ignored", err)
	}
}

func TestIdentitySettings(t *testing.T) {
	env := map[string]string{"DATABASE_URL": "example", "CC_MODULES": "identity.email"}
	get := func(k string) string { return env[k] }
	if _, e := Load(Server, get); e == nil {
		t.Fatal("missing key")
	}
	env["CC_IDENTITY_KEY"] = "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA="
	if _, e := Load(Server, get); e != nil {
		t.Fatal(e)
	}
	env["CC_MODULES"] = "identity.google"
	if _, e := Load(Server, get); e == nil {
		t.Fatal("missing Google client")
	}
	env["CC_MODULES"] = "identity.delivery,identity.email"
	env["CC_DELIVERY_URL"] = "http://example.test"
	env["CC_DELIVERY_TOKEN"] = "test"
	if _, e := Load(Worker, get); e == nil {
		t.Fatal("HTTP gateway accepted")
	}
	env["CC_DELIVERY_URL"] = "https://example.test/deliver"
	if _, e := Load(Worker, get); e != nil {
		t.Fatal(e)
	}
}

func TestDemoIsolation(t *testing.T) {
	env := map[string]string{"CC_MODULES": "staff.access,identity.sessions,profiles.media", "CC_STAFF_ENVIRONMENT": "staging", "CC_DEMO": "synthetic", "DATABASE_URL": "local", "CC_IDENTITY_KEY": "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA="}
	get := func(k string) string { return env[k] }
	if cfg, e := Load(Server, get); e != nil || !cfg.Identity.Demo {
		t.Fatal(e)
	}
	for k, v := range map[string]string{"CC_STAFF_ENVIRONMENT": "production", "CC_MODULES": "staff.access,identity.sessions,identity.email", "CC_DEMO": "true"} {
		old := env[k]
		env[k] = v
		if _, e := Load(Server, get); e == nil {
			t.Fatal(k)
		}
		env[k] = old
	}
}

func TestRegistrationSecrets(t *testing.T) {
	env := map[string]string{"CC_MODULES": "identity.delivery,identity.email", "DATABASE_URL": "local", "CC_IDENTITY_KEY": "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=", "RESEND_API_KEY": "test"}
	get := func(k string) string { return env[k] }
	if _, err := Load(Worker, get); err == nil {
		t.Fatal("missing sender")
	}
	env["CC_EMAIL_FROM"] = "security@example.test"
	if cfg, err := Load(Worker, get); err != nil || cfg.Identity.Gateway != "https://api.resend.com/emails" {
		t.Fatal("invalid gateway")
	}
	env["BREVO_API_KEY"] = "test"
	if _, err := Load(Worker, get); err == nil {
		t.Fatal("ambiguous email providers")
	}
	delete(env, "RESEND_API_KEY")
	if cfg, err := Load(Worker, get); err != nil || !cfg.Identity.Brevo || cfg.Identity.Gateway != "https://api.brevo.com/v3/smtp/email" {
		t.Fatal("Brevo configuration")
	}
	env["CC_MODULES"] = "identity.google"
	env["CC_GOOGLE_CLIENT_ID"] = "local"
	env["CC_GOOGLE_CLIENT_SECRET"] = "test"
	env["CC_WEB_ORIGIN"] = "https://web.example.test"
	env["CC_GOOGLE_CALLBACK"] = "https://api.example.test/v1/auth/google/callback"
	if _, err := Load(Server, get); err == nil {
		t.Fatal("wrong callback host")
	}
	env["CC_GOOGLE_CALLBACK"] = env["CC_WEB_ORIGIN"] + "/v1/auth/google/callback"
	if _, err := Load(Server, get); err != nil {
		t.Fatal(err)
	}
}
