//go:build localintegration

package localobjects

import (
	"errors"
	"io"
	"net/http"
	"strings"
)

// youtube responds only to the disposable stack's synthetic OAuth and video
// requests. Unknown requests fail closed and never leave this process.
func youtube(r *http.Request) (*http.Response, error) {
	const channel = "UCabcdefghijklmnopqrstuv"
	var body string
	switch {
	case r.Method == "POST" && r.URL.String() == "https://oauth2.googleapis.com/token":
		if r.ParseForm() != nil || r.PostForm.Get("client_id") != "local-channel" || r.PostForm.Get("code") != "local-consent" || r.PostForm.Get("code_verifier") == "" {
			return nil, errors.New("invalid local exchange")
		}
		body = `{"access_token":"fixture-video","refresh_token":"fixture-refresh","expires_in":3600,"token_type":"Bearer","scope":"https://www.googleapis.com/auth/youtube.readonly"}`
	case r.Method == "POST" && r.URL.String() == "https://oauth2.googleapis.com/revoke":
		body = "{}"
	case r.Method == "GET" && r.URL.Host == "www.googleapis.com" && r.Header.Get("Authorization") == "Bearer fixture-video":
		switch r.URL.Path {
		case "/youtube/v3/channels":
			body = `{"items":[{"id":"` + channel + `"}]}`
		case "/youtube/v3/videos":
			body = `{"items":[{"id":"abc123def45","snippet":{"channelId":"` + channel + `"},"status":{"privacyStatus":"public"},"statistics":{"viewCount":"4321","commentCount":"0"}}]}`
		}
	}
	if body == "" {
		return nil, errors.New("unexpected local YouTube request")
	}
	return &http.Response{StatusCode: 200, Header: http.Header{"Content-Type": {"application/json"}}, Body: io.NopCloser(strings.NewReader(body)), Request: r}, nil
}
