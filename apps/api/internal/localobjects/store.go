//go:build localintegration

// Package localobjects isolates signed storage traffic in a disposable directory
// shared by local API and worker processes. No storage request leaves the host.
package localobjects

import (
	"bytes"
	"errors"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"strings"
)

var objectPath = regexp.MustCompile("^/temporary/(profiles/[a-f0-9-]{36}[.]jpg|music/[a-f0-9-]{36}/(original|64[.]jpg|128[.]jpg|256[.]jpg|512[.]jpg|1024[.]jpg))$")

type Transport struct{ Delivery http.RoundTripper }

func (t Transport) RoundTrip(r *http.Request) (*http.Response, error) {
	// Only the localintegration binary can redirect the Brevo envelope. Pin
	// the recipient to the loopback sink and its freshly generated certificate.
	if t.Delivery != nil && r.URL.String() == "https://api.brevo.com/v3/smtp/email" && r.Method == "POST" {
		port := os.Getenv("LOCAL_BREVO_PORT")
		if !regexp.MustCompile("^[0-9]{1,5}$").MatchString(port) {
			return nil, errors.New("missing local Brevo sink")
		}
		r = r.Clone(r.Context())
		r.URL.Host = "127.0.0.1:" + port
		r.Host = r.URL.Host
	}
	if t.Delivery != nil && r.URL.Hostname() == "127.0.0.1" && r.URL.Scheme == "https" && r.Method == "POST" {
		return t.Delivery.RoundTrip(r)
	}
	if r.Body != nil {
		defer r.Body.Close()
	}
	if r.URL.Scheme == "https" && (r.URL.Host == "oauth2.googleapis.com" || r.URL.Host == "www.googleapis.com") {
		return youtube(r)
	}
	dir := os.Getenv("LOCAL_OBJECT_DIR")
	if !filepath.IsAbs(dir) || r.URL.Host != "local.r2.cloudflarestorage.com" || !(objectPath.MatchString(r.URL.Path) || (r.Method == http.MethodHead && r.URL.Path == "/temporary")) || !strings.HasPrefix(r.Header.Get("Authorization"), "AWS4-HMAC-SHA256 ") {
		return nil, errors.New("invalid local storage request")
	}
	path := filepath.Join(dir, strings.ReplaceAll(strings.TrimPrefix(r.URL.Path, "/temporary/"), "/", "_"))
	var data []byte
	var err error
	status := 200
	switch r.Method {
	case http.MethodHead:
		// The temporary directory stands in for the private bucket.
		_, err = os.Stat(dir)
	case "PUT":
		data, err = io.ReadAll(r.Body)
		if err == nil {
			err = os.WriteFile(path, data, 0600)
		}
		data = nil
	case "GET":
		data, err = os.ReadFile(path)
	case "DELETE":
		err = os.Remove(path)
	default:
		status = 405
	}
	if errors.Is(err, os.ErrNotExist) {
		status = 404
	} else if err != nil {
		return nil, err
	}
	return &http.Response{StatusCode: status, Body: io.NopCloser(bytes.NewReader(data)), Header: make(http.Header), Request: r}, nil
}
