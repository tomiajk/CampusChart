// Package identity owns passwordless accounts, short-lived proofs and device
// sessions. Profile ownership and staff permissions belong to later modules.
package identity

import (
	"context"
	"crypto/aes"
	"crypto/cipher"
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"errors"
	"net"
	"net/http"
	"regexp"
	"strings"

	"campuscharts/api/internal/config"
	"campuscharts/api/internal/httpapi"
	"campuscharts/api/internal/modules"
	"campuscharts/api/internal/platform/database"
	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"
)

type service struct {
	pool    *pgxpool.Pool
	enabled modules.Set
	key     []byte
	box     cipher.AEAD
	google  googleProvider
}

// Domain separation keeps a leaked delivery key from doubling as a code
// verifier. The GCM implementation prepends a fresh random nonce to each seal.
func newService(pool *pgxpool.Pool, c config.Identity, enabled modules.Set) *service {
	s := &service{pool: pool, key: c.Key, enabled: enabled}
	block, err := aes.NewCipher(s.hash("encryption", "v1"))
	if err != nil {
		panic(err)
	}
	s.box, err = cipher.NewGCMWithRandomNonce(block)
	if err != nil {
		panic(err)
	}
	return s
}

func (s *service) hash(kind, value string) []byte {
	h := hmac.New(sha256.New, s.key)
	h.Write([]byte(kind + "\x00" + value))
	return h.Sum(nil)
}

func (s *service) seal(kind string, data []byte) []byte {
	return s.box.Seal(nil, nil, data, []byte(kind))
}

func (s *service) open(kind string, data []byte) ([]byte, error) {
	return s.box.Open(nil, nil, data, []byte(kind))
}

func token() string {
	var b [32]byte
	rand.Read(b[:])
	return base64.RawURLEncoding.EncodeToString(b[:])
}

type operation struct {
	*service
	ctx                     context.Context
	tx                      pgx.Tx
	req                     *http.Request
	account, session, email string
	generation              int64
	fresh, staff            bool
	authenticator           bool
	factor                  []byte
	step                    int64
}
type result struct {
	status  int
	body    any
	cookies []*http.Cookie
}

func status(n int) result { return result{status: n} }

func reply(n int, v any) result { return result{status: n, body: v} }

type action func(*operation) (result, error)
type object = map[string]any

// Separate rejected proofs from infrastructure failures. A wrong OTP must
// commit its attempt counter. A failed SQL operation must roll everything
// back. Never send credentials to the browser until Commit succeeds.
func (s *service) execute(w http.ResponseWriter, r *http.Request, private bool, fn action) {
	var res result
	err := database.InTx(r.Context(), s.pool, func(tx pgx.Tx) error {
		op := &operation{service: s, ctx: r.Context(), tx: tx, req: r}
		// Take the network bucket before any account locks. Reversing this
		// order for authenticated challenges can deadlock concurrent sign-ins.
		switch r.URL.Path {
		case "/v1/auth/challenges", "/v1/auth/recovery", "/v1/auth/verify", "/v1/auth/continue", "/v1/auth/google":
			ok, e := op.peer()
			if e != nil {
				return e
			}
			if !ok {
				res = status(429)
				return nil
			}
		}
		if private {
			if err := op.authenticate(false); err != nil {
				if errors.Is(err, pgx.ErrNoRows) {
					res = status(401)
					return nil
				}
				return err
			}
		}
		var err error
		res, err = fn(op)
		return err
	})
	if err != nil {
		var pe *pgconn.PgError
		if errors.As(err, &pe) && pe.Code == "23505" {
			httpapi.Error(w, r, 409)
		} else {
			httpapi.Error(w, r, 503)
		}
		return
	}
	for _, cookie := range res.cookies {
		http.SetCookie(w, cookie)
	}
	if res.body != nil {
		httpapi.JSON(w, r, res.status, res.body)
	} else if res.status >= 400 {
		httpapi.Error(w, r, res.status)
	} else {
		w.WriteHeader(res.status)
	}
}

func (s *service) endpoint(private bool, fn action) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) { s.execute(w, r, private, fn) }
}

func jsonAction[T any](s *service, private bool, fn func(*operation, T) (result, error)) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		var input T
		if !httpapi.ReadJSON(w, r, &input, 4096) {
			return
		}
		s.execute(w, r, private, func(o *operation) (result, error) { return fn(o, input) })
	}
}

// Register mounts M01 only for configured processes. No cross-origin requests
// receive CORS permission. Require an explicit non-simple header on mutations
// so browser forms cannot forge even login, refresh or logout.
func Register(router chi.Router, pool *pgxpool.Pool, c config.Identity, enabled modules.Set) {
	s := newService(pool, c, enabled)
	if enabled[modules.Google] {
		s.google = newGoogle(c)
	}
	router.Group(func(r chi.Router) {
		r.Use(func(next http.Handler) http.Handler {
			return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				if !httpapi.SafeRequest(r) {
					httpapi.Error(w, r, 403)
					return
				}
				next.ServeHTTP(w, r)
			})
		})
		if c.Demo {
			r.Post("/v1/auth/demo", s.endpoint(false, newDemo))
		}
		// Reauthentication remains available when optional sign-in paths are paused.
		r.Post("/v1/auth/challenges", s.challenge)
		if enabled[modules.Recovery] {
			r.Post("/v1/auth/recovery", s.recovery)
		}
		r.Post("/v1/auth/verify", s.verify)
		if enabled[modules.Google] {
			r.Post("/v1/auth/google", s.googleStart)
			r.Get("/v1/auth/google/callback", s.googleCallback)
		}
		r.Delete("/v1/me/google", s.endpoint(true, unlinkGoogle))
		r.Post("/v1/auth/continue", jsonAction(s, false, continueLogin))
		r.Post("/v1/auth/refresh", s.endpoint(false, refresh))
		r.Post("/v1/auth/logout", s.endpoint(true, logout))
		r.Get("/v1/me/sessions", s.endpoint(true, listSessions))
		r.Delete("/v1/me/sessions/{id}", s.endpoint(true, revoke))
		r.Delete("/v1/me/sessions", s.endpoint(true, revokeAll))
		r.Get("/v1/me/security", s.endpoint(true, history))
		r.Post("/v1/me/factor", s.endpoint(true, setup))
		r.Post("/v1/me/factor/confirm", jsonAction(s, true, confirm))
		r.Delete("/v1/me/factor", s.endpoint(true, disable))
	})
}

func (o *operation) exec(sql string, args ...any) error {
	_, e := o.tx.Exec(o.ctx, sql, args...)
	return e
}

func (o *operation) row(sql string, args ...any) pgx.Row { return o.tx.QueryRow(o.ctx, sql, args...) }

func (o *operation) audit(event string) error {
	return o.exec("INSERT INTO identity.activity(account_id,event,request_id) VALUES(NULLIF($1,'')::uuid,$2,$3)", o.account, event, httpapi.RequestID(o.ctx))
}

var uuidPattern = regexp.MustCompile("^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$")

// Lock a bucket before counting so multiple API replicas enforce one sliding
// window. Never trust caller-supplied forwarding headers as login evidence.
func (o *operation) limit(scope string, max int) (bool, error) {
	bucket := o.hash("limit", scope)
	if err := o.exec("SELECT pg_advisory_xact_lock(hashtextextended($1,41))", base64.RawURLEncoding.EncodeToString(bucket)); err != nil {
		return false, err
	}
	var n int
	if err := o.row("SELECT count(*) FROM identity.attempt WHERE bucket=$1 AND occurred_at>now()-interval '15 minutes'", bucket).Scan(&n); err != nil {
		return false, err
	}
	if n >= max {
		return false, nil
	}
	return true, o.exec("INSERT INTO identity.attempt(bucket) VALUES($1)", bucket)
}

func (o *operation) peer() (bool, error) {
	ip, _, _ := net.SplitHostPort(o.req.RemoteAddr)
	return o.limit("ip:"+strings.ToLower(ip), 100)
}
