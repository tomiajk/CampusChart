package integrations

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"net/url"
	"slices"
	"strings"
	"time"

	"campuscharts/api/internal/config"
	"golang.org/x/oauth2"
)

const scope = "https://www.googleapis.com/auth/youtube.readonly"

var unavailable = errors.New("provider unavailable")

// Adapter accepts only validated resource IDs. Implementations never receive
// arbitrary URLs or the caller's session cookie.
type Adapter interface {
	Authorize(state, verifier string) string
	Exchange(context.Context, string, string, string) (*oauth2.Token, string, error)
	Preview(context.Context, *oauth2.Token, string, string) (string, error)
	Revoke(context.Context, *oauth2.Token) error
}

type youtube struct {
	oauth2.Config
	client *http.Client
}

// NewYouTube fixes all API origins and rejects redirects before sending any
// credentials to another endpoint. No access to uploads or Google sign-in.
func NewYouTube(c config.Providers) youtube {
	return youtube{oauth2.Config{ClientID: c.ClientID, ClientSecret: c.Secret, RedirectURL: c.Callback, Scopes: []string{scope},
		Endpoint: oauth2.Endpoint{AuthURL: "https://accounts.google.com/o/oauth2/v2/auth", TokenURL: "https://oauth2.googleapis.com/token", AuthStyle: oauth2.AuthStyleInParams}},
		&http.Client{Timeout: 5 * time.Second, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}}
}
func (y youtube) Authorize(state, verifier string) string {
	return y.AuthCodeURL(state, oauth2.S256ChallengeOption(verifier), oauth2.AccessTypeOffline, oauth2.SetAuthURLParam("prompt", "consent select_account"))
}

func (y youtube) get(ctx context.Context, t *oauth2.Token, path string, out any) error {
	req, err := http.NewRequestWithContext(ctx, "GET", "https://www.googleapis.com/youtube/v3/"+path, nil)
	if err != nil {
		return unavailable
	}
	t.SetAuthHeader(req)
	resp, err := y.client.Do(req)
	if err != nil {
		return unavailable
	}
	defer resp.Body.Close()
	if resp.StatusCode == 429 {
		return rateLimited
	}
	if resp.StatusCode == 401 || resp.StatusCode == 403 {
		return denied
	}
	if resp.StatusCode != 200 {
		return unavailable
	}
	return json.NewDecoder(io.LimitReader(resp.Body, 1<<20)).Decode(out)
}

func (y youtube) Exchange(ctx context.Context, code, verifier, want string) (*oauth2.Token, string, error) {
	ctx = context.WithValue(ctx, oauth2.HTTPClient, y.client)
	t, err := y.Config.Exchange(ctx, code, oauth2.VerifierOption(verifier))
	if err != nil || t == nil || !t.Valid() || t.Expiry.IsZero() {
		return nil, "", unavailable
	}
	granted, _ := t.Extra("scope").(string)
	if !slices.Contains(strings.Fields(granted), scope) {
		return nil, "", unavailable
	}
	var list struct{ Items []struct{ ID string } }
	if err = y.get(ctx, t, "channels?part=id&mine=true&maxResults=50", &list); err != nil {
		return nil, "", unavailable
	}
	// Never infer ownership from a pasted public handle or select the first of
	// several channels. The requested ID must be in the authorized result.
	for _, item := range list.Items {
		if channel.MatchString(item.ID) && (item.ID == want || want == "" && len(list.Items) == 1) {
			return t, item.ID, nil
		}
	}
	return nil, "", unavailable
}
func (y youtube) Preview(ctx context.Context, t *oauth2.Token, owner, id string) (string, error) {
	var list struct {
		Items []struct {
			ID      string
			Snippet struct{ ChannelID, Title string }
			Status  struct{ PrivacyStatus, UploadStatus string }
		}
	}
	if err := y.get(ctx, t, "videos?part=snippet,status&id="+url.QueryEscape(id), &list); err != nil {
		return "", err
	}
	if len(list.Items) != 1 {
		return "", unavailable
	}
	item := list.Items[0]
	if item.ID != id || item.Snippet.ChannelID != owner || item.Status.PrivacyStatus != "public" || item.Status.UploadStatus != "processed" {
		return "", unavailable
	}
	return item.Snippet.Title, nil
}
func (y youtube) Revoke(ctx context.Context, t *oauth2.Token) error {
	token := t.RefreshToken
	if token == "" {
		token = t.AccessToken
	}
	req, err := http.NewRequestWithContext(ctx, "POST", "https://oauth2.googleapis.com/revoke", strings.NewReader(url.Values{"token": {token}}.Encode()))
	if err != nil {
		return unavailable
	}
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	resp, err := y.client.Do(req)
	if err != nil {
		return unavailable
	}
	defer resp.Body.Close()
	if resp.StatusCode == 200 {
		return nil
	}
	// A retry after a lost success response may encounter an already invalid grant.
	var body struct{ Error string }
	if resp.StatusCode == 400 && json.NewDecoder(io.LimitReader(resp.Body, 4096)).Decode(&body) == nil && body.Error == "invalid_token" {
		return nil
	}
	return unavailable
}
