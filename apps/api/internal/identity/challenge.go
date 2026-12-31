package identity

import (
	"crypto/hmac"
	"crypto/rand"
	"errors"
	"fmt"
	"math/big"
	"net/http"
	"net/mail"
	"regexp"
	"strings"

	"campuscharts/api/internal/httpapi"
	"campuscharts/api/internal/modules"
	"github.com/jackc/pgx/v5"
)

var phonePattern = regexp.MustCompile(`^\+[1-9][0-9]{7,14}$`)

func email(raw string) string {
	v := strings.ToLower(strings.TrimSpace(raw))
	a, e := mail.ParseAddress(v)
	if e != nil || a.Address != v || len(v) > 254 {
		return ""
	}
	return v
}

type challengeRequest struct {
	Purpose string `json:"purpose"`
	Target  string `json:"target,omitempty"`
}
type verification struct {
	ID       string `json:"challenge_id"`
	Purpose  string `json:"purpose"`
	Code     string `json:"code"`
	Factor   string `json:"factor,omitempty"`
	NewEmail string `json:"new_email,omitempty"`
}

func privatePurpose(p string) bool { return p == "email" || p == "phone" || p == "reauth" }

func capability(p string) string {
	switch p {
	case "login", "email":
		return modules.Email
	case "phone":
		return modules.Phone
	case "recover_phone", "recover_email", "replacement":
		return modules.Recovery
	case "reauth":
		return modules.Sessions
	}
	return ""
}

func (s *service) allowed(p string) bool {
	if p == "reauth" {
		return true
	}
	if (p == "recover_phone" || p == "replacement") && !s.enabled[modules.Phone] {
		return false
	}
	return s.enabled[capability(p)]
}

func (s *service) challenge(w http.ResponseWriter, r *http.Request) {
	var in challengeRequest
	if !httpapi.ReadJSON(w, r, &in, 4096) {
		return
	}
	if in.Purpose != "login" && !privatePurpose(in.Purpose) {
		httpapi.Error(w, r, 422)
		return
	}
	if !s.allowed(in.Purpose) {
		httpapi.Error(w, r, 404)
		return
	}
	s.execute(w, r, privatePurpose(in.Purpose), func(o *operation) (result, error) {
		if in.Purpose == "reauth" {
			in.Target = o.email
		}
		if (in.Purpose == "email" || in.Purpose == "phone") && !o.fresh {
			return status(403), nil
		}
		return o.issue(in.Purpose, in.Target)
	})
}

func (s *service) recovery(w http.ResponseWriter, r *http.Request) {
	var in challengeRequest
	if !httpapi.ReadJSON(w, r, &in, 4096) {
		return
	}
	s.execute(w, r, false, func(o *operation) (result, error) {
		switch in.Purpose {
		case "manual":
			// A support request confers no access. Collect only a reply address.
			address := email(in.Target)
			if address == "" {
				return status(422), nil
			}

			var id string
			e := o.row("INSERT INTO identity.review(payload) VALUES($1) RETURNING id::text", o.seal("review", []byte(address))).Scan(&id)
			return reply(202, object{"review_id": id}), e
		case "recover_email", "recover_phone":
			if !s.allowed(in.Purpose) {
				return status(404), nil
			}
			return o.issue(in.Purpose, in.Target)
		}
		return status(422), nil
	})
}

// Serialize by destination across API replicas. Every request, including a
// decoy for an unknown recovery address, observes the same send policy.
func (o *operation) issue(p, target string) (result, error) {
	if p == "phone" || p == "recover_phone" {
		if !phonePattern.MatchString(target) {
			return status(422), nil
		}
	} else {
		target = email(target)
		if target == "" {
			return status(422), nil
		}
	}

	if e := o.exec("SELECT pg_advisory_xact_lock(hashtextextended($1,42))", target); e != nil {
		return result{}, e
	}
	var limited bool
	if e := o.row("SELECT count(*)>=5 OR count(*) FILTER(WHERE created_at>now()-interval '60 seconds')>0 FROM identity.challenge WHERE target=$1 AND created_at>now()-interval '1 hour'", target).Scan(&limited); e != nil {
		return result{}, e
	}
	if limited {
		return status(429), nil
	}
	send := true
	if p == "login" || p == "recover_email" || p == "recover_phone" {
		column := "email"
		if p == "recover_phone" {
			column = "phone"
		}
		err := o.row("SELECT id::text,generation FROM identity.account WHERE "+column+"=$1", target).Scan(&o.account, &o.generation)
		if errors.Is(err, pgx.ErrNoRows) {
			send = p == "login" && o.enabled[modules.Signup]
		} else if err != nil {
			return result{}, err
		}
	}
	if err := o.exec("UPDATE identity.challenge SET used_at=now() WHERE target=$1 AND used_at IS NULL", target); err != nil {
		return result{}, err
	}
	n, err := rand.Int(rand.Reader, big.NewInt(1000000))
	if err != nil {
		return result{}, err
	}
	code := fmt.Sprintf("%06d", n.Int64())
	var id string
	if err = o.row("SELECT gen_random_uuid()::text").Scan(&id); err != nil {
		return result{}, err
	}
	digest := o.hash("otp:"+id, code)
	if !send {
		digest = o.hash("decoy", token())
	}
	if err = o.exec(`INSERT INTO identity.challenge(id,account_id,session_id,generation,target,purpose,digest)
 VALUES($1,NULLIF($2,'')::uuid,NULLIF($3,'')::uuid,$4,$5,$6,$7)`, id, o.account, o.session, o.generation, target, p, digest); err != nil {
		return result{}, err
	}
	if send {
		if err = o.enqueue(message{Target: target, Event: p, Code: code}, id, capability(p)); err != nil {
			return result{}, err
		}
	}
	return reply(202, object{"challenge_id": id}), nil
}

func (s *service) verify(w http.ResponseWriter, r *http.Request) {
	var in verification
	if !httpapi.ReadJSON(w, r, &in, 4096) {
		return
	}
	if !uuidPattern.MatchString(in.ID) || capability(in.Purpose) == "" {
		httpapi.Error(w, r, 422)
		return
	}
	if !s.allowed(in.Purpose) {
		httpapi.Error(w, r, 404)
		return
	}
	s.execute(w, r, privatePurpose(in.Purpose), func(o *operation) (result, error) { return o.consume(in) })
}

func (o *operation) consume(in verification) (result, error) {

	var owner, sid, target, purpose string
	var digest []byte
	var generation int64
	err := o.row(`SELECT coalesce(account_id::text,''),coalesce(session_id::text,''),generation,target,purpose,digest
 FROM identity.challenge WHERE id=$1 AND used_at IS NULL AND attempts<5 AND expires_at>now() FOR UPDATE`, in.ID).Scan(&owner, &sid, &generation, &target, &purpose, &digest)
	if errors.Is(err, pgx.ErrNoRows) {
		return status(401), o.audit("invalid_proof")
	}
	if err != nil {
		return result{}, err
	}
	if purpose != in.Purpose || sid != o.session {
		return status(401), nil
	}
	if owner != "" && o.account == "" {
		if err = o.load(owner); err != nil {
			return result{}, err
		}
	}
	if owner != o.account || generation != o.generation {
		return status(401), nil
	}
	if ok, e := o.limit("login:"+target, 15); e != nil || !ok {
		return status(429), e
	}
	if !hmac.Equal(digest, o.hash("otp:"+in.ID, in.Code)) {
		if err = o.exec("UPDATE identity.challenge SET attempts=attempts+1 WHERE id=$1", in.ID); err != nil {
			return result{}, err
		}
		return status(401), o.failed()
	}
	// Staff recovery must go through independently reviewed recovery.
	if o.staff && (purpose == "recover_email" || purpose == "recover_phone" || purpose == "replacement") {
		return status(403), nil
	}
	if purpose == "reauth" || purpose == "recover_email" || purpose == "recover_phone" {
		if res, e := o.checkFactor(in.Factor); e != nil || res.status != 0 {
			return res, e
		}
	}
	if err = o.exec("UPDATE identity.challenge SET used_at=now() WHERE id=$1", in.ID); err != nil {
		return result{}, err
	}
	switch purpose {
	case "login":
		if owner == "" {
			if !o.enabled[modules.Signup] {
				return status(403), nil
			}
			if err = o.create(target); err != nil {
				return result{}, err
			}
		}
		return o.login()
	case "reauth":
		if err = o.exec("UPDATE identity.session SET fresh_until=now()+interval '5 minutes',authenticator_until=CASE WHEN $2 THEN now()+interval '5 minutes' END WHERE id=$1", o.session, o.authenticator); err != nil {
			return result{}, err
		}
		return status(204), o.audit("reauthenticated")
	case "recover_phone":
		// Phone proves access to the prior number, never ownership of a new email.
		return o.issue("replacement", in.NewEmail)
	case "recover_email":
		if err = o.invalidate(false); err != nil {
			return result{}, err
		}
		if err = o.notify("recovered"); err != nil {
			return result{}, err
		}
		return o.credentials(false)
	case "email", "phone":
		if !o.fresh {
			return status(403), nil
		}
	}
	if purpose == "phone" {
		err = o.exec("UPDATE identity.account SET phone=$1,phone_verified_at=now() WHERE id=$2", target, owner)
	} else {
		// Remove the former Google sign-in path when replacing an email.
		err = o.exec("UPDATE identity.account SET email=$1,email_verified_at=now() WHERE id=$2", target, owner)
		if err == nil {
			err = o.exec("DELETE FROM identity.google WHERE account_id=$1", owner)
		}
	}
	if err != nil {
		return result{}, err
	}
	if err = o.invalidate(purpose != "replacement"); err != nil {
		return result{}, err
	}
	// o.email still contains the previous verified contact.
	if err = o.notify(purpose + "_changed"); err != nil {
		return result{}, err
	}
	if purpose == "replacement" {
		o.email = target
		return o.credentials(false)
	}
	return status(204), nil
}

func (o *operation) create(address string) error {
	if err := o.row("INSERT INTO identity.account(email) VALUES($1) RETURNING id::text,email,generation", address).Scan(&o.account, &o.email, &o.generation); err != nil {
		return err
	}
	return o.exec("INSERT INTO identity.activation(account_id,request_id) VALUES($1,$2)", o.account, httpapi.RequestID(o.ctx))
}

func (o *operation) failed() error {
	if err := o.audit("proof_failed"); err != nil || o.account == "" {
		return err
	}
	var flag bool
	if err := o.row(`SELECT count(*) FILTER(WHERE event='proof_failed')>=3 AND count(*) FILTER(WHERE event='suspicious_login')=0 FROM identity.activity WHERE account_id=$1 AND occurred_at>now()-interval '15 minutes'`, o.account).Scan(&flag); err != nil {
		return err
	}
	if flag {
		return o.notify("suspicious_login")
	}
	return nil
}
