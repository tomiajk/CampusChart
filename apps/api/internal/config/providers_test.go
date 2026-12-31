package config

import (
	"encoding/base64"
	"testing"

	"campuscharts/api/internal/modules"
)

func TestProviderSwitches(t *testing.T) {
	env := map[string]string{}
	get := func(name string) string { return env[name] }
	c := Config{Modules: modules.Set{modules.YouTube: true, modules.SongLinks: true}}
	if err := c.loadProviders(Server, get); err != nil {
		t.Fatal("link-only deployment needs no OAuth credentials", err)
	}
	c.Modules[modules.Connections] = true
	if c.loadProviders(Server, get) == nil {
		t.Fatal("accepted missing secrets")
	}
	env["CC_PROVIDER_KEY"] = base64.StdEncoding.EncodeToString(make([]byte, 32))
	env["CC_YOUTUBE_CLIENT_ID"] = "youtube"
	env["CC_YOUTUBE_CLIENT_SECRET"] = "test"
	env["CC_YOUTUBE_CALLBACK"] = "https://example.test/v1/connections/youtube/callback"
	if err := c.loadProviders(Server, get); err != nil {
		t.Fatal(err)
	}
	env["CC_GOOGLE_CLIENT_ID"] = "youtube"
	if c.loadProviders(Server, get) == nil {
		t.Fatal("reused login client")
	}
	c.Modules = modules.Set{modules.ProviderCleanup: true}
	if err := c.loadProviders(Worker, get); err != nil {
		t.Fatal("cleanup should stay available during pause", err)
	}
}
