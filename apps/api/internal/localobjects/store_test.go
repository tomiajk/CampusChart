//go:build localintegration

package localobjects

import (
	"io"
	"net/http"
	"strings"
	"testing"
)

func TestSharedStorage(t *testing.T) {
	t.Setenv("LOCAL_OBJECT_DIR", t.TempDir())
	const bucket = "https://local.r2.cloudflarestorage.com/temporary/"
	const key = "profiles/12345678-abcd-1234-abcd-123456789abc.jpg"
	api, worker := Transport{}, Transport{}
	request := func(method, url string) *http.Request {
		t.Helper()
		r, err := http.NewRequest(method, url, strings.NewReader("photo"))
		if err != nil {
			t.Fatal(err)
		}
		r.Header.Set("Authorization", "AWS4-HMAC-SHA256 test")
		return r
	}
	for _, tc := range []struct {
		transport Transport
		method    string
		status    int
	}{
		{api, "PUT", 200}, {worker, "GET", 200}, {worker, "DELETE", 200}, {api, "GET", 404}, {worker, "DELETE", 404},
	} {
		res, err := tc.transport.RoundTrip(request(tc.method, bucket+key))
		if err != nil {
			t.Fatal(err)
		}
		body, err := io.ReadAll(res.Body)
		res.Body.Close()
		if err != nil || res.StatusCode != tc.status || tc.method == "GET" && tc.status == 200 && string(body) != "photo" {
			t.Fatalf("%s returned %d with %q: %v", tc.method, res.StatusCode, body, err)
		}
	}
	unsigned := request("PUT", bucket+key)
	unsigned.Header.Del("Authorization")
	for _, r := range []*http.Request{unsigned, request("GET", bucket+"../"+key), request("GET", "https://example.invalid/temporary/"+key), request("GET", bucket+"music/unknown/original")} {
		if _, err := api.RoundTrip(r); err == nil {
			t.Fatal("accepted invalid request", r.URL)
		}
	}
}

func TestLocalProviderBoundaries(t *testing.T) {
	for _, tc := range []struct {
		method, url, token string
		allowed            bool
	}{
		{"GET", "https://www.googleapis.com/youtube/v3/videos?id=abc123def45", "fixture-video", true},
		{"GET", "https://www.googleapis.com/youtube/v3/videos?id=abc123def45", "other", false},
		{"GET", "https://www.googleapis.com/youtube/v3/unknown", "fixture-video", false},
		{"GET", "http://www.googleapis.com/youtube/v3/channels", "fixture-video", false},
		{"POST", "https://oauth2.googleapis.com/token", "", false},
	} {
		req, err := http.NewRequest(tc.method, tc.url, strings.NewReader("code=unknown"))
		if err != nil {
			t.Fatal(err)
		}
		req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
		req.Header.Set("Authorization", "Bearer "+tc.token)
		res, err := (Transport{}).RoundTrip(req)
		if res != nil {
			res.Body.Close()
		}
		if (err == nil) != tc.allowed {
			t.Errorf("%s %s: allowed=%v, error=%v", tc.method, tc.url, tc.allowed, err)
		}
	}
}
