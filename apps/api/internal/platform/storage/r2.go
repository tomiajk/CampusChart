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

	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/aws/aws-sdk-go-v2/aws"
	"github.com/aws/aws-sdk-go-v2/aws/signer/v4"
)

// R2 addresses one fixed bucket. Callers supply database-generated IDs only.
type R2 struct {
	// Demo is set only in the isolated synthetic staging profile.
	Demo   *pgxpool.Pool
	Bucket string
	Access string
	Secret string
}

// CheckBucket authenticates a read-only HeadBucket request. It never lists
// keys or writes data, and does not establish permission to upload objects.
func (s R2) CheckBucket(ctx context.Context) error {
	_, err := s.object(ctx, http.MethodHead, "", nil)
	return err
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
	if s.Demo != nil {
		switch method {
		case "GET":
			var b []byte
			err := s.Demo.QueryRow(ctx, "SELECT content FROM cc_demo.object WHERE path=$1", path).Scan(&b)
			return b, err
		case "DELETE":
			_, err := s.Demo.Exec(ctx, "DELETE FROM cc_demo.object WHERE path=$1", path)
			return nil, err
		case "PUT":
			_, err := s.Demo.Exec(ctx, "INSERT INTO cc_demo.object(path,content) VALUES($1,$2) ON CONFLICT(path) DO UPDATE SET content=excluded.content", path, data)
			return nil, err
		default:
			return nil, errors.New("unsupported object method")
		}
	}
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
	timeout := 4 * time.Second
	if method == http.MethodPut {
		timeout = 15 * time.Second
	}
	client := http.Client{Timeout: timeout, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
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
	// Never serve a truncated rendition with a successful HTTP status.
	const limit = 5 << 20
	image, err := io.ReadAll(io.LimitReader(res.Body, limit+1))
	if err != nil {
		return nil, err
	}
	if len(image) > limit {
		return nil, errors.New("storage response too large")
	}
	return image, nil
}
