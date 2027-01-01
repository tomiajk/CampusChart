package identity

import (
	"encoding/base64"
	"errors"
	"math"
	"net/http"
	"strconv"
	"strings"
	"time"

	"campuscharts/api/internal/httpapi"
	"github.com/go-chi/chi/v5"
	"github.com/jackc/pgx/v5"
)

const (
	accessName  = "__Host-cc-access"
	refreshName = "__Host-cc-refresh"
	live        = "revoked_at IS NULL AND expires_at>now() AND last_used>now()-interval '720 hours'"
)

func cookie(name, value string, seconds int) *http.Cookie {
	return &http.Cookie{Name: name, Value: value, Path: "/", Secure: true, HttpOnly: true, SameSite: http.SameSiteLaxMode, MaxAge: seconds}
}

func closed() result {
	return result{status: 204, cookies: []*http.Cookie{cookie(accessName, "", -1), cookie(refreshName, "", -1)}}
}

func (o *operation) load(id string) error {
	err := o.row("SELECT id::text,email,generation,staff,factor,last_step FROM identity.account WHERE id=$1 FOR UPDATE", id).Scan(&o.account, &o.email, &o.generation, &o.staff, &o.factor, &o.step)
	o.founder = false
	if err == nil && o.staff && o.factor == nil {
		// Only the deployment-provisioned staging owner can sign in without a factor.
		err = o.row("SELECT EXISTS(SELECT FROM staff.live WHERE account=$1 AND environment='staging' AND role='owner' AND founder_direct)", id).Scan(&o.founder)
	}
	return err
}

// Lock the owner before locking any device. Recheck the digest after waiting
// for the lock so simultaneous refreshes cannot both rotate the same token.
func (o *operation) authenticate(refresh bool) error {
	name, column, condition := accessName, "access_hash", " AND access_until>now()"
	if refresh {
		name, column, condition = refreshName, "refresh_hash", ""
	}
	c, err := o.req.Cookie(name)
	if err != nil || len(c.Value) != 43 {
		return pgx.ErrNoRows
	}
	digest := o.hash(name, c.Value)
	var id string
	if err = o.row("SELECT account_id::text FROM identity.session WHERE "+column+"=$1", digest).Scan(&id); err != nil {
		return err
	}
	if err = o.load(id); err != nil {
		return err
	}
	if o.staff && !o.founder && o.factor == nil {
		return pgx.ErrNoRows
	}
	return o.row("UPDATE identity.session SET last_used=now() WHERE account_id=$1 AND "+column+"=$2 AND "+live+condition+" RETURNING id::text,coalesce(fresh_until>now(),false)", id, digest).Scan(&o.session, &o.fresh)
}

// Rotate both credentials together. Only the browser receives raw tokens.
// The absolute session expiry is fixed by the original INSERT.
func (o *operation) credentials(rotate bool) (result, error) {
	access, refresh := token(), token()
	a, b := o.hash(accessName, access), o.hash(refreshName, refresh)
	if rotate {
		if err := o.exec("UPDATE identity.session SET access_hash=$1,refresh_hash=$2,access_until=least(expires_at,now()+interval '15 minutes') WHERE id=$3", a, b, o.session); err != nil {
			return result{}, err
		}
	} else {
		// One admitted browser session occupies one device slot. Store a coarse
		// label rather than raw user-agent strings or a persistent fingerprint.
		device := "browser"
		for _, label := range []string{"Android", "iPhone", "Windows", "Macintosh", "Linux"} {
			if strings.Contains(o.req.UserAgent(), label) {
				device = label
				break
			}
		}
		if err := o.row("INSERT INTO identity.session(account_id,device,access_hash,refresh_hash) VALUES($1,$2,$3,$4) RETURNING id::text", o.account, device, a, b).Scan(&o.session); err != nil {
			return result{}, err
		}
		if err := o.notify("new_device"); err != nil {
			return result{}, err
		}
	}
	event := "signed_in"
	if rotate {
		event = "refreshed"
	}
	if err := o.audit(event); err != nil {
		return result{}, err
	}
	return result{status: 200, body: object{"account_id": o.account, "session_id": o.session}, cookies: []*http.Cookie{cookie(accessName, access, 900), cookie(refreshName, refresh, 90*86400)}}, nil
}

func refresh(o *operation) (result, error) {
	err := o.authenticate(true)
	if errors.Is(err, pgx.ErrNoRows) {
		return status(401), nil
	}
	if err != nil {
		return result{}, err
	}
	return o.credentials(true)
}

type device struct {
	ID      string    `json:"id"`
	Device  string    `json:"device"`
	Created time.Time `json:"created_at"`
	Last    time.Time `json:"last_used"`
	Current bool      `json:"current"`
}

func (o *operation) devices() ([]device, error) {
	rows, e := o.tx.Query(o.ctx, "SELECT id::text,device,created_at,last_used,id::text=$2 FROM identity.session WHERE account_id=$1 AND "+live+" ORDER BY created_at,id", o.account, o.session)
	if e != nil {
		return nil, e
	}
	return pgx.CollectRows(rows, pgx.RowToStructByPos[device])
}

func listSessions(o *operation) (result, error) {
	ds, e := o.devices()
	return reply(200, ds), e
}

func logout(o *operation) (result, error) { return o.remove(o.session) }

func revoke(o *operation) (result, error) { return o.remove(chi.URLParam(o.req, "id")) }

func (o *operation) remove(id string) (result, error) {
	if !uuidPattern.MatchString(id) {
		return status(404), nil
	}
	tag, err := o.tx.Exec(o.ctx, "UPDATE identity.session SET revoked_at=now() WHERE id=$1 AND account_id=$2 AND "+live, id, o.account)
	if err != nil {
		return result{}, err
	}
	if tag.RowsAffected() == 0 {
		return status(404), nil
	}
	if err = o.audit("signed_out"); err != nil {
		return result{}, err
	}
	if id == o.session {
		return closed(), nil
	}
	return status(204), o.notify("device_removed")
}

func revokeAll(o *operation) (result, error) {
	if err := o.invalidate(false); err != nil {
		return result{}, err
	}
	return closed(), o.notify("all_devices_removed")
}

// Incrementing generation also revokes pending proofs. Keep only the current
// device after changing a factor or contact. Recovery keeps none.
func (o *operation) invalidate(keep bool) error {
	if err := o.exec("UPDATE identity.account SET generation=generation+1 WHERE id=$1", o.account); err != nil {
		return err
	}
	if err := o.exec("UPDATE identity.session SET revoked_at=now() WHERE account_id=$1 AND revoked_at IS NULL AND NOT ($2 AND id::text=$3)", o.account, keep, o.session); err != nil {
		return err
	}
	if keep {
		return o.exec("UPDATE identity.session SET fresh_until=NULL,authenticator_until=NULL WHERE id=$1", o.session)
	}
	return nil
}

type activity struct {
	ID    int64     `json:"id"`
	Event string    `json:"event"`
	At    time.Time `json:"at"`
}

func history(o *operation) (result, error) {
	// An opaque cursor is an event ID bound to the owner's history by the
	// account predicate. Fetch one extra row to detect another page.
	before, ok := decodeCursor(o.req.URL.Query().Get("cursor"))
	if !ok {
		return status(422), nil
	}
	rows, err := o.tx.Query(o.ctx, "SELECT id,event,occurred_at FROM identity.activity WHERE account_id=$1 AND occurred_at>now()-interval '2160 hours' AND id<$2 ORDER BY id DESC LIMIT 51", o.account, before)
	if err != nil {
		return result{}, err
	}
	events, err := pgx.CollectRows(rows, pgx.RowToStructByPos[activity])
	if err != nil {
		return result{}, err
	}
	next := ""
	if len(events) > 50 {
		next = encodeCursor(events[49].ID)
		events = events[:50]
	}
	return reply(200, object{"events": events, "next_cursor": next}), nil
}

func (o *operation) admit(replace string) (result, error) {
	ds, err := o.devices()
	if err != nil {
		return result{}, err
	}
	if len(ds) >= 5 {
		if replace == "" {
			proof, err := o.proof("admit", nil)
			return reply(409, object{"code": "device_limit", "request_id": httpapi.RequestID(o.ctx), "proof": proof, "sessions": ds}), err
		}
		res, err := o.remove(replace)
		if err != nil || res.status != 204 {
			return res, err
		}
	}
	return o.credentials(false)
}

func encodeCursor(id int64) string {
	return base64.RawURLEncoding.EncodeToString([]byte(strconv.FormatInt(id, 10)))
}

func decodeCursor(s string) (int64, bool) {
	if s == "" {
		return math.MaxInt64, true
	}
	raw, err := base64.RawURLEncoding.DecodeString(s)
	n, e := strconv.ParseInt(string(raw), 10, 64)
	return n, err == nil && e == nil && n > 0
}
