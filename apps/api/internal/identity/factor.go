package identity

import (
	"errors"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/pquerna/otp"
	"github.com/pquerna/otp/totp"
)

// A continuation is scoped to one operation. Only its digest is stored.
// Replacing a device never requires submitting an OTP a second time.
func (o *operation) proof(kind string, secret []byte) (string, error) {
	value := token()
	return value, o.exec("INSERT INTO identity.proof(digest,account_id,generation,session_id,purpose,secret) VALUES($1,$2,$3,NULLIF($4,'')::uuid,$5,$6)", o.hash("proof", value), o.account, o.generation, o.session, kind, secret)
}

type continuation struct {
	Proof   string `json:"proof"`
	Factor  string `json:"factor,omitempty"`
	Replace string `json:"replace,omitempty"`
}

func continueLogin(o *operation, in continuation) (result, error) {

	digest := o.hash("proof", in.Proof)
	var id, kind string
	err := o.row("SELECT account_id::text FROM identity.proof WHERE digest=$1 AND purpose IN ('factor','admit')", digest).Scan(&id)
	if errors.Is(err, pgx.ErrNoRows) {
		return status(401), nil
	}
	if err != nil {
		return result{}, err
	}
	if err = o.load(id); err != nil {
		return result{}, err
	}
	err = o.row("SELECT purpose FROM identity.proof WHERE digest=$1 AND generation=$2 AND expires_at>now() FOR UPDATE", digest, o.generation).Scan(&kind)
	if errors.Is(err, pgx.ErrNoRows) {
		return status(401), nil
	}
	if err != nil {
		return result{}, err
	}
	if kind == "factor" {
		res, e := o.checkFactor(in.Factor)
		if e != nil || res.status != 0 {
			return res, e
		}
	} else if in.Replace == "" {
		return status(422), nil
	}
	if err = o.exec("DELETE FROM identity.proof WHERE digest=$1", digest); err != nil {
		return result{}, err
	}
	return o.admit(in.Replace)
}

func (o *operation) login() (result, error) {
	if o.staff && !o.founder && o.factor == nil {
		return status(403), nil
	}
	if o.factor != nil {
		p, e := o.proof("factor", nil)
		return reply(202, object{"proof": p, "next": "factor"}), e
	}
	return o.admit("")
}

// Accept one step of clock skew. Remember the actual matched step so the
// same authenticator code cannot satisfy two simultaneous requests.
func matchStep(secret, code string, now time.Time, last int64) int64 {
	for _, offset := range []int64{0, -1, 1} {
		step := now.Unix()/30 + offset
		if step <= last {
			continue
		}
		ok, err := totp.ValidateCustom(code, secret, time.Unix(step*30, 0), totp.ValidateOpts{Period: 30, Digits: otp.DigitsSix, Algorithm: otp.AlgorithmSHA1})
		if err == nil && ok {
			return step
		}
	}
	return -1
}

func (o *operation) checkFactor(code string) (result, error) {
	if o.factor == nil {
		if o.staff && !o.founder {
			return status(403), nil
		}
		return result{}, nil
	}
	if ok, err := o.limit("factor:"+o.account, 10); err != nil || !ok {
		return status(429), err
	}
	secret, err := o.open("factor:"+o.account, o.factor)
	if err != nil {
		return result{}, err
	}
	step := matchStep(string(secret), code, time.Now(), o.step)
	if step >= 0 {
		// Keep the stronger proof separate from a successful backup-code login.
		o.authenticator = true
		return result{}, o.exec("UPDATE identity.account SET last_step=$1 WHERE id=$2", step, o.account)
	}
	tag, err := o.tx.Exec(o.ctx, "DELETE FROM identity.backup WHERE account_id=$1 AND digest=$2", o.account, o.hash("backup:"+o.account, code))
	if err != nil {
		return result{}, err
	}
	if tag.RowsAffected() == 1 {
		return result{}, o.notify("backup_used")
	}
	return status(401), o.failed()
}

func setup(o *operation) (result, error) {
	if !o.fresh {
		return status(403), nil
	}
	if o.factor != nil {
		return status(409), nil
	}
	key, err := totp.Generate(totp.GenerateOpts{Issuer: "CampusCharts", AccountName: o.email})
	if err != nil {
		return result{}, err
	}
	p, err := o.proof("setup", o.seal("factor:"+o.account, []byte(key.Secret())))
	return reply(200, object{"uri": key.URL(), "proof": p}), err
}

type confirmation struct {
	Proof string `json:"proof"`
	Code  string `json:"code"`
}

// Confirm possession before enabling the factor. Store only keyed digests
// of the recovery codes. A transactional DELETE makes redemption single-use.
func confirm(o *operation, in confirmation) (result, error) {
	if !o.fresh || o.factor != nil {
		return status(403), nil
	}
	if ok, err := o.limit("setup:"+o.account, 5); err != nil || !ok {
		return status(429), err
	}
	var sealed []byte
	err := o.row("SELECT secret FROM identity.proof WHERE digest=$1 AND account_id=$2 AND session_id=$3 AND generation=$4 AND purpose='setup' AND expires_at>now()", o.hash("proof", in.Proof), o.account, o.session, o.generation).Scan(&sealed)
	if errors.Is(err, pgx.ErrNoRows) {
		return status(401), nil
	}
	if err != nil {
		return result{}, err
	}
	secret, err := o.open("factor:"+o.account, sealed)
	if err != nil {
		return result{}, err
	}
	step := matchStep(string(secret), in.Code, time.Now(), -1)
	if step < 0 {
		return status(401), o.failed()
	}
	if err = o.exec("UPDATE identity.account SET factor=$1,last_step=$2 WHERE id=$3", sealed, step, o.account); err != nil {
		return result{}, err
	}
	codes := make([]string, 10)
	for i := range codes {
		codes[i] = token()[:22]
		if err = o.exec("INSERT INTO identity.backup(account_id,digest) VALUES($1,$2)", o.account, o.hash("backup:"+o.account, codes[i])); err != nil {
			return result{}, err
		}
	}
	if err = o.invalidate(true); err != nil {
		return result{}, err
	}
	return reply(200, object{"backup_codes": codes}), o.notify("factor_enabled")
}

func disable(o *operation) (result, error) {
	if !o.fresh || o.staff {
		return status(403), nil
	}
	if o.factor == nil {
		return status(404), nil
	}
	if err := o.exec("UPDATE identity.account SET factor=NULL,last_step=-1 WHERE id=$1", o.account); err != nil {
		return result{}, err
	}
	if err := o.exec("DELETE FROM identity.backup WHERE account_id=$1", o.account); err != nil {
		return result{}, err
	}
	if err := o.invalidate(true); err != nil {
		return result{}, err
	}
	return status(204), o.notify("factor_disabled")
}
