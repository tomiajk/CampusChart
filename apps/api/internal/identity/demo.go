package identity

// newDemo creates only a fresh, non-staff identity. No caller-supplied
// identifier is accepted and this route can never reopen a previous account.
func newDemo(o *operation) (result, error) {
	if _, err := o.req.Cookie(refreshName); err == nil {
		return status(409), nil
	}
	if ok, err := o.limit("synthetic-signup", 40); err != nil || !ok {
		return status(429), err
	}
	var address string
	if err := o.row("SELECT gen_random_uuid()::text || '@example.test' FROM staff.deployment WHERE environment='staging' AND (SELECT count(*) FROM identity.account)<500").Scan(&address); err != nil {
		return result{}, err
	}
	if err := o.create(address); err != nil {
		return result{}, err
	}
	return o.credentials(false)
}
