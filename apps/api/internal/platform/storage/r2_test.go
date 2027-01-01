package storage

import (
	"bytes"
	"context"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestBucketAccess(t *testing.T) {
	for _, status := range []int{200, 403, 404, 307} {
		server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if r.Method != "HEAD" || r.URL.RequestURI() != "/private" || !strings.HasPrefix(r.Header.Get("Authorization"), "AWS4-HMAC-SHA256 Credential=fixture/") || r.Header.Get("X-Amz-Content-Sha256") == "" {
				t.Error("expected signed bucket HEAD")
			}
			if status == 307 {
				w.Header().Set("Location", "/redirect")
			}
			w.WriteHeader(status)
		}))
		bucket := R2{Bucket: server.URL + "/private", Access: "fixture", Secret: "dummy"}
		err := bucket.CheckBucket(context.Background())
		server.Close()
		if (err == nil) != (status == 200) {
			t.Errorf("status %d: %v", status, err)
		}
	}
}

func TestRejectOversizedRendition(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		_, _ = w.Write(bytes.Repeat([]byte{1}, (5<<20)+1))
	}))
	defer server.Close()
	store := R2{Bucket: server.URL, Access: "fixture", Secret: "dummy"}
	if b, err := store.MusicObject(context.Background(), "GET", "sample/512.jpg", nil); err == nil || b != nil {
		t.Error("accepted partial rendition")
	}
}
