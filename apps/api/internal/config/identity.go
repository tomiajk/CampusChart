package config

import (
	"encoding/base64"
	"errors"
	"net/mail"
	"net/url"
	"strings"

	"campuscharts/api/internal/modules"
)

// Identity contains secrets. Only the delivery worker receives gateway credentials.
type Identity struct {
	Demo                             bool
	Key                              []byte
	EmailFrom                        string
	Brevo                            bool
	Gateway, GatewayToken            string
	GoogleID, GoogleSecret, Callback string
}

func (c *Config) loadIdentity(role Role, get func(string) string) error {
	if role == Server && !c.Modules.Identity() || role == Worker && !c.Modules[modules.Delivery] {
		return nil
	}
	key, err := base64.StdEncoding.DecodeString(get("CC_IDENTITY_KEY"))
	if err != nil || len(key) != 32 {
		return errors.New("CC_IDENTITY_KEY must encode 32 random bytes in base64")
	}
	c.Identity.Key = key
	if role == Worker {
		c.Identity.Gateway = get("CC_DELIVERY_URL")
		c.Identity.GatewayToken = get("CC_DELIVERY_TOKEN")
		resend, brevo := strings.TrimSpace(get("RESEND_API_KEY")), strings.TrimSpace(get("BREVO_API_KEY"))
		if resend != "" && brevo != "" {
			return errors.New("select only one transactional email provider")
		}
		if resend != "" || brevo != "" {
			from := strings.TrimSpace(get("CC_EMAIL_FROM"))
			addr, err := mail.ParseAddress(from)
			if err != nil || addr.Address != from || strings.ContainsAny(from, "\r\n") || c.Modules[modules.Phone] || c.Identity.Gateway != "" || c.Identity.GatewayToken != "" {
				return errors.New("transactional mail requires a single verified CC_EMAIL_FROM address and email-only delivery")
			}
			c.Identity.Gateway = "https://api.resend.com/emails"
			c.Identity.GatewayToken = resend
			if brevo != "" {
				c.Identity.Brevo = true
				c.Identity.Gateway = "https://api.brevo.com/v3/smtp/email"
				c.Identity.GatewayToken = brevo
			}
			c.Identity.EmailFrom = from
		}
		if !https(c.Identity.Gateway) || strings.TrimSpace(c.Identity.GatewayToken) == "" {
			return errors.New("identity.delivery requires HTTPS CC_DELIVERY_URL and CC_DELIVERY_TOKEN")
		}
	}
	if role == Server && c.Modules[modules.Google] {
		c.Identity.GoogleID = get("CC_GOOGLE_CLIENT_ID")
		c.Identity.GoogleSecret = get("CC_GOOGLE_CLIENT_SECRET")
		c.Identity.Callback = get("CC_GOOGLE_CALLBACK")
		if c.Identity.GoogleID == "" || c.Identity.GoogleSecret == "" || !https(c.Identity.Callback) || !strings.HasSuffix(c.Identity.Callback, "/v1/auth/google/callback") || (get("CC_WEB_ORIGIN") != "" && c.Identity.Callback != get("CC_WEB_ORIGIN")+"/v1/auth/google/callback") {
			return errors.New("configure Google client ID, secret and HTTPS callback")
		}
	}
	return nil
}

func https(raw string) bool {
	u, e := url.Parse(raw)
	return e == nil && u.Scheme == "https" && u.Hostname() != "" && u.User == nil && u.Fragment == "" && u.RawQuery == ""
}
