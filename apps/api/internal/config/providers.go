package config

import (
	"encoding/base64"
	"errors"
	"strings"

	"campuscharts/api/internal/modules"
)

// Providers uses a dedicated client and encryption key. Identity sessions
// remain valid when provider authorization is disabled or rotated.
type Providers struct {
	Key, Previous              []byte
	ClientID, Secret, Callback string
}

func (c *Config) loadProviders(role Role, get func(string) string) error {
	flags := c.Modules
	if (flags[modules.Sync] || flags[modules.ManualRefresh]) && !flags[modules.Analytics] {
		return errors.New("sync and manual refresh require integrations.analytics")
	}
	if (flags[modules.Imports] || flags[modules.Analytics]) && !flags[modules.Connections] {
		return errors.New("imports and analytics require account connections")
	}
	if !flags[modules.Connections] && !(role == Worker && flags[modules.ProviderCleanup]) {
		return nil
	}
	if flags[modules.Connections] && !flags[modules.YouTube] {
		return errors.New("account connections require integrations.youtube")
	}
	p := &c.Providers
	var err error
	p.Key, err = base64.StdEncoding.DecodeString(get("CC_PROVIDER_KEY"))
	if err != nil || len(p.Key) != 32 || get("CC_PROVIDER_KEY") == get("CC_IDENTITY_KEY") {
		return errors.New("configure a separate 32-byte base64 provider key")
	}
	if raw := get("CC_PROVIDER_PREVIOUS_KEY"); raw != "" {
		p.Previous, err = base64.StdEncoding.DecodeString(raw)
		if err != nil || len(p.Previous) != 32 {
			return errors.New("invalid previous provider key")
		}
	}
	if role == Server || flags[modules.Sync] {
		p.ClientID = get("CC_YOUTUBE_CLIENT_ID")
		p.Secret = get("CC_YOUTUBE_CLIENT_SECRET")
		p.Callback = get("CC_YOUTUBE_CALLBACK")
		if p.ClientID == "" || p.Secret == "" || p.ClientID == get("CC_GOOGLE_CLIENT_ID") || !https(p.Callback) || !strings.HasSuffix(p.Callback, "/v1/connections/youtube/callback") {
			return errors.New("configure dedicated YouTube credentials and HTTPS callback")
		}
	}
	return nil
}
