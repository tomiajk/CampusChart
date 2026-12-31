# 004 · Identity and session decisions

18 December 2026 · Phase 4 implementation defaults for M01, revisions 12–17

## Why server-side sessions

An owner must be able to revoke a different device immediately. Opaque random
tokens let PostgreSQL enforce that rule on every authenticated request. Store
keyed digests, return only Secure, HttpOnly, SameSite=Lax host cookies and
use a same-origin custom header for mutations. This design trades one database
check per protected operation for immediate revocation. See the
[OWASP session guide](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html).
Successful authentication updates the idle timer. Each admitted session counts
as a device and keeps a coarse platform label. No device fingerprint is required.

## Transaction and proof boundaries

Go distinguishes an expected denial from a failed operation. Returning an
error from the transaction callback rolls back SQL, including any attempt
counter. For a wrong code, return the denial as the HTTP result and a nil
database error so the counter survives. Emit cookies only after commit.
Acquire the account row before counting devices or rotating digests. Recheck
the digest after acquiring the lock. An immutable creation deadline limits
even a continuously refreshed device.

Purpose, contact, generation and optional session bind short-lived proofs.
A generation change invalidates previously issued proofs. A successful
account creation inserts its activation fact within the same transaction.
Mandatory alerts and codes use sealed database messages. The worker leases
with SKIP LOCKED and releases the connection before network I/O. A repeated
send uses the same gateway key. The HTTP API never returns an OTP.

## Provisional security defaults

- Limit OTP sends per contact to one per minute and five per hour. This
  extends the adopted email limits to SMS. Limit verification attempts to
  15 per target, 10 factor checks per account and five setup checks per
  account in 15 minutes. Count up to 100 authentication requests per direct
  peer per 15 minutes. Proxy forwarding headers are untrusted. A shared proxy
  needs a reviewed client IP policy before deployment.
- Three failed proofs for an account in 15 minutes produce a suspicious-login
  event and mandatory notice, at most once per window. Success does not
  erase prior evidence. The activity window does not set audit retention.
- The [Google ID token guidance](https://developers.google.com/identity/gsi/web/guides/verify-google-id-token)
  informs the Gmail and Workspace trust boundary. Verify issuer, audience,
  signature, expiry, state, nonce and PKCE. Bind to issuer and subject.
  Third-party email requires OTP ownership and explicit linking. Identity
  scopes do not authorize YouTube access.
- Use the [TOTP standard](https://www.rfc-editor.org/rfc/rfc6238) with
  six digits, a 30-second step and one step of clock tolerance. Record the
  matched step under the account lock to reject replay. Store backup codes
  as keyed digests. Delete one atomically on successful redemption.
- Require OTP and any existing second factor for fresh proof and automated
  recovery. Staff without enrollment fail closed. Staff provisioning must
  occur after enrollment. Manual review grants no session.

The [runbook](../modules/identity.md) lists unresolved operational choices.
