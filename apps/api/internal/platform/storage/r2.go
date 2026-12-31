// Package storage provides access to private Cloudflare R2 objects.
package storage

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"io"
	"net/http"
	"time"

	"github.com/aws/aws-sdk-go-v2/aws"
	"github.com/aws/aws-sdk-go-v2/aws/signer/v4"
)

// R2 addresses one fixed bucket. Callers supply database-generated IDs only.
type R2 struct {
	Bucket string
	Access string
	Secret string
}

// Object signs each operation without exposing storage credentials to clients.
func (s R2) Object(ctx context.Context, method, id string, data []byte) ([]byte, error) {
	return s.object(ctx, method, "/profiles/"+id+".jpg", data)
}

// MusicObject isolates private masters and reviewed renditions from profile objects.
func (s R2) MusicObject(ctx context.Context, method, key string, data []byte) ([]byte, error) {
	return s.object(ctx, method, "/music/"+key, data)
}
func (s R2) object(ctx context.Context, method, path string, data []byte) ([]byte, error) {
	req, e := http.NewRequestWithContext(ctx, method, s.Bucket+path, bytes.NewReader(data))
	if e != nil {
		return nil, e
	}
	sum := sha256.Sum256(data)
	hash := hex.EncodeToString(sum[:])
	req.Header.Set("X-Amz-Content-Sha256", hash)
	if method == "PUT" {
		req.Header.Set("Content-Type", http.DetectContentType(data))
	}
	cred := aws.Credentials{AccessKeyID: s.Access, SecretAccessKey: s.Secret}
	if e = v4.NewSigner().SignHTTP(ctx, cred, req, hash, "s3", "auto", time.Now()); e != nil {
		return nil, e
	}
	client := http.Client{Timeout: 4 * time.Second, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
	res, e := client.Do(req)
	if e != nil {
		return nil, e
	}
	defer res.Body.Close()
	if res.StatusCode == 404 && method == "DELETE" {
		return nil, nil
	}
	if res.StatusCode < 200 || res.StatusCode >= 300 {
		return nil, errors.New("storage request rejected")
	}
	if method != "GET" {
		return nil, nil
	}
	return io.ReadAll(io.LimitReader(res.Body, 5<<20))
}
