package integrations

import (
	"encoding/json"
	"io"
	"net/http"
	"net/url"
	"strings"
	"testing"
	"time"

	"campuscharts/api/internal/config"
	"golang.org/x/oauth2"
)

type transport func(*http.Request) (*http.Response, error)

func (f transport) RoundTrip(r *http.Request) (*http.Response, error) { return f(r) }

func TestYouTubeAPI(t *testing.T) {
	y := NewYouTube(config.Providers{ClientID: "id", Secret: "test", Callback: "https://example.test/v1/connections/youtube/callback"})
	state, verifier := oauth2.GenerateVerifier(), oauth2.GenerateVerifier()
	auth, err := url.Parse(y.Authorize(state, verifier))
	if err != nil || auth.Query().Get("scope") != scope || auth.Query().Get("state") != state || auth.Query().Get("code_challenge") != oauth2.S256ChallengeFromVerifier(verifier) {
		t.Fatal("incorrect consent request")
	}
	ch := "UC1234567890123456789012"
	private := false
	y.client.Transport = transport(func(r *http.Request) (*http.Response, error) {
		if r.URL.Scheme != "https" {
			t.Fatal("insecure provider request")
		}
		var body string
		switch r.URL.Host + r.URL.Path {
		case "oauth2.googleapis.com/token":
			if r.PostFormValue("code_verifier") != verifier {
				t.Fatal("missing proof")
			}
			body = `{"access_token":"test","token_type":"Bearer","expires_in":3600,"scope":"` + scope + `"}`
		case "www.googleapis.com/youtube/v3/channels":
			if r.URL.Query().Get("mine") != "true" || r.Header.Get("Authorization") != "Bearer test" {
				t.Fatal("missing authorization")
			}
			body = `{"items":[{"id":"` + ch + `"}]}`
		case "www.googleapis.com/youtube/v3/videos":
			status := "public"
			if private {
				status = "private"
			}
			body = `{"items":[{"id":"12345678901","snippet":{"channelId":"` + ch + `","title":"Example"},"status":{"privacyStatus":"` + status + `","uploadStatus":"processed"},"statistics":{"viewCount":"0","commentCount":"2"}}]}`
		case "oauth2.googleapis.com/revoke":
			if r.URL.RawQuery != "" || r.PostFormValue("token") != "test" {
				t.Fatal("unexpected revocation payload")
			}
			body = "{}"
		default:
			t.Fatal("unexpected provider origin or route")
		}
		if !json.Valid([]byte(body)) {
			t.Fatal("invalid test response")
		}
		return &http.Response{StatusCode: 200, Header: http.Header{"Content-Type": {"application/json"}}, Body: io.NopCloser(strings.NewReader(body))}, nil
	})
	ctx := t.Context()
	token, got, err := y.Exchange(ctx, "code", verifier, ch)
	if err != nil || got != ch || token.Expiry.Before(time.Now()) {
		t.Fatal("channel selection failed", err)
	}
	if _, _, err = y.Exchange(ctx, "code", verifier, "UC9876543210987654321098"); err == nil {
		t.Fatal("wrong channel accepted")
	}
	if title, e := y.Preview(ctx, token, ch, "12345678901"); e != nil || title != "Example" {
		t.Fatal(e)
	}
	counts, _, err := y.Observe(ctx, token, ch, "12345678901")
	if err != nil || counts.Views == nil || *counts.Views != 0 || counts.Likes != nil || counts.Comments == nil || *counts.Comments != 2 {
		t.Fatal("wrong metric semantics", err)
	}
	private = true
	if _, e := y.Preview(ctx, token, ch, "12345678901"); e == nil {
		t.Fatal("private recording exposed")
	}
	if _, _, e := y.Observe(ctx, token, ch, "12345678901"); e != removed {
		t.Fatal("private video still counted")
	}
	if e := y.Revoke(ctx, token); e != nil {
		t.Fatal(e)
	}
}
