package identity

import (
	"context"
	"crypto/hmac"
	"encoding/base64"
	"encoding/json"
	"errors"
	"net/http"
	"strings"
	"time"

	"campuscharts/api/internal/config"
	"campuscharts/api/internal/httpapi"
	"campuscharts/api/internal/modules"
	"github.com/coreos/go-oidc/v3/oidc"
	"github.com/jackc/pgx/v5"
	"golang.org/x/oauth2"
)

const issuer = "https://accounts.google.com"
const stateCookie = "__Host-cc-google"

type claims struct {
	Subject  string `json:"sub"`
	Address  string `json:"email"`
	Verified bool   `json:"email_verified"`
	Domain   string `json:"hd"`
}
type oauthState struct {
	State, Nonce, Verifier, Session string
	Expires                         int64
}
type googleProvider interface {
	start(oauthState) string
	exchange(context.Context, string, oauthState) (claims, error)
}
type google struct {
	client   oauth2.Config
	verifier *oidc.IDTokenVerifier
}

func newGoogle(c config.Identity) *google {
	// Fixed endpoints prevent tokens from selecting a key server. Discovery
	// and YouTube authorization are unnecessary for identity-only scopes.
	keys := oidc.NewRemoteKeySet(context.Background(), "https://www.googleapis.com/oauth2/v3/certs")
	return &google{
		client: oauth2.Config{
			ClientID: c.GoogleID, ClientSecret: c.GoogleSecret, RedirectURL: c.Callback,
			Scopes: []string{"openid", "email"},
			Endpoint: oauth2.Endpoint{
				AuthURL:   issuer + "/o/oauth2/v2/auth",
				TokenURL:  "https://oauth2.googleapis.com/token",
				AuthStyle: oauth2.AuthStyleInParams,
			},
		},
		verifier: oidc.NewVerifier(issuer, keys, &oidc.Config{ClientID: c.GoogleID}),
	}
}

func (g *google) start(st oauthState) string {
	return g.client.AuthCodeURL(st.State, oauth2.S256ChallengeOption(st.Verifier), oidc.Nonce(st.Nonce))
}

func (g *google) exchange(ctx context.Context, code string, st oauthState) (claims, error) {
	var c claims
	tokens, err := g.client.Exchange(ctx, code, oauth2.VerifierOption(st.Verifier))
	if err != nil {
		return c, err
	}
	raw, _ := tokens.Extra("id_token").(string)
	id, err := g.verifier.Verify(ctx, raw)
	if err != nil {
		return c, err
	}
	if id.Nonce != st.Nonce || id.Subject == "" {
		return c, errors.New("invalid Google proof")
	}
	return c, id.Claims(&c)
}

func (s *service) googleStart(w http.ResponseWriter, r *http.Request) {
	var input struct {
		Link bool `json:"link"`
	}
	if !httpapi.ReadJSON(w, r, &input, 4096) {
		return
	}
	s.execute(w, r, input.Link, func(o *operation) (result, error) {
		if input.Link && !o.fresh {
			return status(403), nil
		}

		st := oauthState{token(), token(), oauth2.GenerateVerifier(), o.session, time.Now().Unix() + 300}
		data, e := json.Marshal(st)
		if e != nil {
			return result{}, e
		}
		value := base64.RawURLEncoding.EncodeToString(s.seal("oauth", data))
		return result{status: 200, body: object{"url": s.google.start(st)}, cookies: []*http.Cookie{cookie(stateCookie, value, 300)}}, nil
	})
}

func (s *service) googleCallback(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Referrer-Policy", "no-referrer")
	c, err := r.Cookie(stateCookie)
	if err != nil {
		httpapi.Error(w, r, 401)
		return
	}
	http.SetCookie(w, cookie(stateCookie, "", -1))
	raw, err := base64.RawURLEncoding.DecodeString(c.Value)
	if err != nil {
		httpapi.Error(w, r, 401)
		return
	}
	data, err := s.open("oauth", raw)
	var st oauthState
	q := r.URL.Query()
	if err != nil || json.Unmarshal(data, &st) != nil || st.Expires <= time.Now().Unix() || !hmac.Equal([]byte(st.State), []byte(q.Get("state"))) || q.Get("code") == "" {
		httpapi.Error(w, r, 401)
		return
	}
	// Exchange before acquiring a database connection. Google codes are single-use.
	profile, err := s.google.exchange(r.Context(), q.Get("code"), st)
	if err != nil {
		httpapi.Error(w, r, 401)
		return
	}
	s.execute(w, r, st.Session != "", func(o *operation) (result, error) { return o.googleAccount(profile, st.Session) })
}

func (o *operation) googleAccount(c claims, session string) (result, error) {
	if session != "" && (session != o.session || !o.fresh) {
		return status(403), nil
	}
	var owner string
	err := o.row("SELECT account_id::text FROM identity.google WHERE issuer=$1 AND subject=$2", issuer, c.Subject).Scan(&owner)
	if err == nil {
		if session != "" {
			return status(409), nil
		}
		if err = o.load(owner); err != nil {
			return result{}, err
		}
		// A concurrent unlink can win the account lock while we wait.
		var linked bool
		if err = o.row("SELECT EXISTS(SELECT FROM identity.google WHERE account_id=$1 AND subject=$2)", owner, c.Subject).Scan(&linked); err != nil {
			return result{}, err
		}
		if !linked {
			return status(401), nil
		}
		return o.login()
	}
	if !errors.Is(err, pgx.ErrNoRows) {
		return result{}, err
	}
	addr := email(c.Address)
	if addr == "" {
		return status(403), nil
	}
	if session == "" {
		// For third-party domains Google may only have verified ownership
		// in the past. Require current email OTP and explicit linking instead.
		if !c.Verified || (!strings.HasSuffix(addr, "@gmail.com") && c.Domain == "") {
			return reply(403, object{"code": "email_verification_required", "request_id": httpapi.RequestID(o.ctx)}), nil
		}
		var conflict bool
		if err = o.row("SELECT EXISTS(SELECT FROM identity.account WHERE email=$1)", addr).Scan(&conflict); err != nil {
			return result{}, err
		}
		if conflict {
			return status(409), nil
		}
		if !o.enabled[modules.Signup] {
			return status(403), nil
		}
		if err = o.create(addr); err != nil {
			return result{}, err
		}
	} else if addr != o.email {
		return status(403), nil
	}
	if err = o.exec("INSERT INTO identity.google(account_id,issuer,subject) VALUES($1,$2,$3)", o.account, issuer, c.Subject); err != nil {
		return result{}, err
	}
	if session != "" {
		return status(204), o.notify("google_linked")
	}
	return o.login()
}

func unlinkGoogle(o *operation) (result, error) {
	if !o.fresh || !o.enabled[modules.Email] {
		return status(403), nil
	}
	tag, e := o.tx.Exec(o.ctx, "DELETE FROM identity.google WHERE account_id=$1", o.account)
	if e != nil {
		return result{}, e
	}
	if tag.RowsAffected() == 0 {
		return status(404), nil
	}
	if e = o.invalidate(true); e != nil {
		return result{}, e
	}
	return status(204), o.notify("google_unlinked")
}
