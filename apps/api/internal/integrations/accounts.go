package integrations

import (
	"context"
	"crypto/aes"
	"crypto/cipher"
	"crypto/sha256"
	"encoding/json"
	"errors"
	"net/http"
	"net/url"
	"time"

	"campuscharts/api/internal/config"
	"campuscharts/api/internal/httpapi"
	"campuscharts/api/internal/identity"
	"github.com/jackc/pgx/v5"
	"golang.org/x/oauth2"
)

// The standard library generates and prefixes a fresh nonce per seal.
// Associated data prevents moving a token to another artist or grant row.
func seal(key []byte, label string, plain []byte) ([]byte, error) {
	block, err := aes.NewCipher(key)
	if err != nil {
		return nil, err
	}
	g, err := cipher.NewGCMWithRandomNonce(block)
	if err != nil {
		return nil, err
	}
	return g.Seal(nil, nil, plain, []byte(label)), nil
}
func unseal(c config.Providers, label string, data []byte) ([]byte, error) {
	for _, key := range [][]byte{c.Key, c.Previous} {
		if len(key) != 32 {
			continue
		}
		block, _ := aes.NewCipher(key)
		g, err := cipher.NewGCMWithRandomNonce(block)
		if err != nil {
			return nil, err
		}
		if plain, e := g.Open(nil, nil, data, []byte(label)); e == nil {
			return plain, nil
		}
	}
	return nil, unavailable
}
func token(c config.Providers, artist, id string, data []byte) (*oauth2.Token, error) {
	raw, err := unseal(c, "youtube:"+artist+":"+id, data)
	if err != nil {
		return nil, err
	}
	var t oauth2.Token
	if json.Unmarshal(raw, &t) != nil || t.AccessToken == "" {
		return nil, unavailable
	}
	return &t, nil
}

func (a action) account(r *http.Request, op string, in input) (int, any, error) {
	if op == "connections" {
		return a.read(`SELECT coalesce(jsonb_agg(t),'[]') FROM (SELECT id,provider,external_id,primary_account,expires,
 CASE WHEN expires<=now() THEN 'expired' ELSE 'connected' END state
 FROM integrations.connection WHERE artist=$1 ORDER BY primary_account DESC,id)t`, a.artist)
	}
	if op == "callback" {
		return a.callback(r)
	}
	if !a.owner.Fresh {
		return 403, nil, nil
	}
	if op == "start" {
		if in.Channel != "" && !channel.MatchString(in.Channel) {
			return 422, nil, nil
		}
		state, v := oauth2.GenerateVerifier(), oauth2.GenerateVerifier()
		digest := sha256.Sum256([]byte(state))
		encrypted, err := seal(a.cfg.Key, "pkce:"+a.artist, []byte(v))
		if err != nil {
			return 0, nil, err
		}
		_, err = a.tx.Exec(a.ctx, `INSERT INTO integrations.flow(digest,artist,verifier,requested_channel) VALUES($1,$2,$3,$4)
 ON CONFLICT(artist) DO UPDATE SET digest=excluded.digest,verifier=excluded.verifier,requested_channel=excluded.requested_channel,expires=excluded.expires`, digest[:], a.artist, encrypted, in.Channel)
		if err != nil {
			return 0, nil, err
		}
		if _, _, err = a.audit("", "Connecting"); err != nil {
			return 0, nil, err
		}
		return 200, object{"authorization_url": a.adapter.Authorize(state, v)}, nil
	}
	if !uuid.MatchString(in.Connection) {
		return 422, nil, nil
	}
	id := in.Connection
	var external string
	var secret []byte
	var valid bool
	if err := a.row("SELECT external_id,credential,expires>now() FROM integrations.connection WHERE id=$1 AND artist=$2 FOR UPDATE", id, a.artist).Scan(&external, &secret, &valid); err != nil {
		return 0, nil, err
	}
	switch op {
	case "disconnect":
		// Cancel pending callbacks too. The database trigger queues remote
		// revocation in this same commit, including on conversion and erasure.
		if _, err := a.tx.Exec(a.ctx, "DELETE FROM integrations.flow WHERE artist=$1", a.artist); err != nil {
			return 0, nil, err
		}
		if _, err := a.tx.Exec(a.ctx, "DELETE FROM integrations.connection WHERE id=$1", id); err != nil {
			return 0, nil, err
		}
		_, err := a.tx.Exec(a.ctx, `UPDATE integrations.connection SET primary_account=true WHERE id=(
 SELECT id FROM integrations.connection WHERE artist=$1 ORDER BY primary_account DESC,connected_at LIMIT 1)`, a.artist)
		if err == nil {
			err = a.owner.Security("provider_disconnected")
		}
		return 204, nil, err
	case "primary":
		if !valid {
			return 409, nil, nil
		}
		if _, err := a.tx.Exec(a.ctx, "UPDATE integrations.connection SET primary_account=false WHERE artist=$1", a.artist); err != nil {
			return 0, nil, err
		}
		if _, err := a.tx.Exec(a.ctx, "UPDATE integrations.connection SET primary_account=true WHERE id=$1", id); err != nil {
			return 0, nil, err
		}
		return a.audit(id, "PrimaryChanged")
	case "import":
		if !video.MatchString(in.Video) {
			return 422, nil, nil
		}
		t, err := token(a.cfg, a.artist, id, secret)
		if err != nil {
			return 0, nil, err
		}
		if !valid || !t.Valid() {
			return 409, nil, nil
		}
		// Return a suggestion only. Even the channel owner must preview, declare
		// and submit a link for review through the normal manual path.
		return 200, http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			title, err := a.adapter.Preview(r.Context(), t, external, in.Video)
			if err != nil {
				httpapi.Error(w, r, 503)
				return
			}
			var current bool
			if err = a.db.QueryRow(r.Context(), "SELECT EXISTS(SELECT FROM integrations.connection WHERE id=$1 AND credential=$2 AND expires>now())", id, secret).Scan(&current); err != nil {
				httpapi.Error(w, r, 503)
				return
			}
			if !current {
				httpapi.Error(w, r, 409)
				return
			}
			httpapi.JSON(w, r, 200, object{"title": title, "url": "https://www.youtube.com/watch?v=" + in.Video})
		}), nil
	}
	return 404, nil, nil
}

func (a action) callback(r *http.Request) (int, any, error) {
	q, e := url.ParseQuery(r.URL.RawQuery)
	if e != nil || len(q["state"]) != 1 || len(q.Get("state")) != 43 || len(q["code"]) > 1 || len(q["error"]) > 1 {
		return 400, nil, nil
	}
	digest := sha256.Sum256([]byte(q.Get("state")))
	var encrypted []byte
	var want string
	err := a.row(`SELECT verifier,requested_channel FROM integrations.flow WHERE artist=$1 AND digest=$2 AND expires>now() AND length(verifier)>0 FOR UPDATE`, a.artist, digest[:]).Scan(&encrypted, &want)
	if errors.Is(err, pgx.ErrNoRows) {
		return 409, nil, nil
	}
	if err != nil {
		return 0, nil, err
	}
	verifier, err := unseal(a.cfg, "pkce:"+a.artist, encrypted)
	if err != nil {
		return 0, nil, err
	}
	// Consume before network IO. Even denial and failed exchanges must commit
	// consumption. Returning a 4xx directly from Guard would roll it back.
	if _, err = a.tx.Exec(a.ctx, "UPDATE integrations.flow SET verifier=''::bytea WHERE artist=$1", a.artist); err != nil {
		return 0, nil, err
	}
	denied := q.Has("error") || q.Get("code") == "" || len(q.Get("code")) > 4096
	if denied {
		if _, _, err = a.audit("", "PermissionDenied"); err != nil {
			return 0, nil, err
		}
	}
	return 200, http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Referrer-Policy", "no-referrer")
		if denied {
			httpapi.Error(w, r, 403)
			return
		}
		ctx, cancel := context.WithTimeout(r.Context(), 7*time.Second)
		defer cancel()
		t, ch, err := a.adapter.Exchange(ctx, q.Get("code"), string(verifier), want)
		if err != nil || t == nil || !t.Valid() || !channel.MatchString(ch) || want != "" && want != ch {
			httpapi.Error(w, r, 503)
			return
		}
		// The first transaction has ended. Reauthenticate and fence out any
		// disconnect, replacement flow or deactivation that raced the exchange.
		a.guard(w, r, func(ctx context.Context, tx pgx.Tx, u identity.Owner) (int, any, error) {
			if u.ID != a.owner.ID {
				return 403, nil, nil
			}
			b := action{a.service, ctx, tx, u, a.artist}
			tag, e := tx.Exec(ctx, `DELETE FROM integrations.flow WHERE artist=$1 AND digest=$2 AND expires>now()
 AND EXISTS(SELECT FROM music.artist WHERE id=$1 AND account_id=$3)`, a.artist, digest[:], u.ID)
			if e != nil {
				return 0, nil, e
			}
			if tag.RowsAffected() != 1 {
				return 409, nil, nil
			}
			return b.connect(ch, t)
		})
	}), nil
}

func (a action) connect(ch string, t *oauth2.Token) (int, any, error) {
	var id string
	var count int
	var reconnect bool
	err := a.row(`SELECT coalesce(max(id::text) FILTER(WHERE external_id=$2),gen_random_uuid()::text),
 count(*),count(*) FILTER(WHERE external_id=$2)>0 FROM integrations.connection WHERE artist=$1`, a.artist, ch).Scan(&id, &count, &reconnect)
	if err != nil {
		return 0, nil, err
	}
	if count >= 3 && !reconnect {
		return 409, nil, nil
	}
	raw, err := json.Marshal(t)
	if err != nil {
		return 0, nil, err
	}
	encrypted, err := seal(a.cfg.Key, "youtube:"+a.artist+":"+id, raw)
	if err != nil {
		return 0, nil, err
	}
	_, err = a.tx.Exec(a.ctx, `INSERT INTO integrations.connection(id,artist,provider,external_id,primary_account,scope,credential,expires)
 VALUES($1,$2,'youtube',$3,$4,$5,$6,$7)
 ON CONFLICT(id) DO UPDATE SET credential=excluded.credential,expires=excluded.expires,connected_at=now()`, id, a.artist, ch, count == 0, scope, encrypted, t.Expiry)
	if err != nil {
		return 0, nil, err
	}
	if _, _, err = a.audit(id, "Connected"); err != nil {
		return 0, nil, err
	}
	return 200, object{"connection_id": id}, a.owner.Security("provider_connected")
}
