# M01 · Passwordless identity and sessions

18 December 2026 · [OpenAPI 0.3.0](../../contracts/openapi.yaml) ·
[Workflow diagrams](../architecture/identity.md) · [ERD](../database/identity.md) ·
[Design decisions](../decisions/004-identity.md)

## Enable a test deployment

1. Run the [migration command](../database/schema.md) with a deployment role.
   Migration 002 creates the identity schema. The runtime account needs the
   appropriate table and sequence grants. Use a disposable database for tests.
2. Store a cryptographically random 32-byte secret encoded as standard base64
   in CC_IDENTITY_KEY. Supply the same secret to API and delivery processes
   in one environment. Keep environments separate. Changing this key without
   a migration invalidates sessions and makes existing sealed records unreadable.
3. Serve the API behind HTTPS on the browser's origin. Preserve Set-Cookie
   headers separately. Do not log cookies, query strings, OTPs, request bodies,
   Google authorization URLs, authenticator URIs or backup codes at the proxy.
4. Configure the delivery worker and confirm delivery to controlled test
   contacts before enabling signup. The HTTP server and worker each read
   CC_MODULES once. Restart to change the allowlist.

| Switch | Responsibility |
| --- | --- |
| identity.sessions | Keep session management, reauthentication and account protection available when optional sign-in methods are paused. Include this explicitly during a pause. Other identity API methods enable this core automatically. |
| identity.email | Email login and address replacement. |
| identity.signup | Allow creating a new account via email or trusted Google. Has no effect by itself. |
| identity.phone | Verify an optional phone, replace it and allow phone recovery with identity.recovery. No phone-only sign-in. |
| identity.recovery | Email recovery, optional phone recovery and manual review requests. |
| identity.google | Start and complete Google login and explicit linking. Unlink remains available through the core with verified email sign-in enabled. |
| identity.delivery | Worker-only delivery and expiry cleanup. Enable the matching email, phone and recovery switches on that worker for their code messages. Mandatory alerts and reauthentication are independent of marketing preferences. |

Example server configuration from apps/api after supplying DATABASE_URL and
CC_IDENTITY_KEY through the deployment environment.

```powershell
$env:CC_MODULES="identity.sessions,identity.email,identity.signup,identity.phone,identity.recovery"
go run ./cmd/server
```

Example single worker invocation in a separate shell. Schedule frequently
enough for five-minute proofs. Use a separate worker from badges for an
independent connection budget and execution deadline.

```powershell
$env:CC_MODULES="identity.delivery,identity.email,identity.phone,identity.recovery"
go run ./cmd/worker
```

## Delivery adapter

Provide CC_DELIVERY_URL and CC_DELIVERY_TOKEN in the worker environment only.
The gateway receives an HTTPS POST with a bearer token, a stable
Idempotency-Key UUID and a JSON body. It must deduplicate retries, choose
SMS for E.164 targets, render a template by event and acknowledge acceptance
with a 2xx response. Redirects are refused. No provider account is provisioned
by this repository.

| JSON field | Meaning |
| --- | --- |
| target | Destination email or verified or proposed E.164 phone |
| event | Code purpose, or new_device, device_removed, all_devices_removed, suspicious_login, backup_used, recovered, replacement_changed, email_changed, phone_changed, google_linked, google_unlinked, factor_enabled or factor_disabled |
| code | Six-digit string on code messages only. Preserve leading zeroes. |

One invocation leases up to 25 messages with a 30-second retry delay and
four-second HTTP timeout per send, subject to the worker deadline. Failed sends
remain queued. Monitor failed batches and queue age. OTP deliveries are skipped
after expiry, use or exhaustion. The gateway must protect the notification
content and must never return codes to API clients.

## Client flow

Use a same-origin browser client with cookies enabled. Send X-CC-Request
with value 1 on every POST and DELETE. JSON bodies require application/json
and have a 4096-byte limit. The [contract](../../contracts/openapi.yaml) lists
the exact field names and return types. All paths below are relative to /v1.

1. POST /auth/challenges with purpose login and target email. The server
   returns 202 and a challenge_id. Signup and returning users share this
   path. A decoy response protects unknown contacts when signup is unavailable.
2. POST /auth/verify with challenge_id, purpose and code as a string. A 200
   sets secure cookies and returns account_id and session_id. A 202 with
   next=factor requires POST /auth/continue with proof and factor. The latter
   accepts a current authenticator code or a single-use backup code.
3. A 409 device_limit returns five sessions and a fresh proof. Submit that
   proof and replace equal to the selected session UUID to /auth/continue.
   Abandoning the flow leaves all devices unchanged.
4. POST /auth/refresh once when the access cookie expires. Serialize refresh
   between tabs. Parallel refreshes cannot both redeem one refresh cookie.
   POST /auth/logout revokes this device. With expired access, refresh first.
   GET /me/sessions lists devices. DELETE /me/sessions/{id} revokes one.
   DELETE /me/sessions revokes all.
5. GET /me/security returns up to 50 owner events over 90 days. Pass the
   next_cursor value as cursor to get the next page. Stop at an empty string.

### Contact changes and authenticator enrollment

For manual key entry in account settings, follow the [enrollment guide](../testing/phase-19-16.md).

Request a challenge with purpose reauth and no target. Verify the code with
purpose reauth and include factor if enabled. A 204 grants five minutes of
fresh authentication on this session. A refresh never grants freshness.
The resend limit also applies here, so allow 60 seconds after login.

- Use purpose email or phone with the replacement target. Complete verification
  on the same fresh session. Previous contacts remain valid until commit.
  Successful replacement signs out other devices. An email change also unlinks
  Google and notifies the former address.
- POST /me/factor returns a setup URI and proof. Display the URI privately
  in a compatible authenticator. POST /me/factor/confirm with proof and
  code. Show the ten backup codes once. DELETE /me/factor requires another
  fresh proof. Staff cannot disable the factor.

### Recovery

POST /auth/recovery with target and purpose recover_email or recover_phone.
Verify using /auth/verify and the same purpose. Include factor when enrolled.
For phone recovery include new_email too. The 202 response supplies a second
challenge ID. Verify that code with purpose replacement. Success invalidates
every previous session and proof before issuing a new session. Use manual
with a reachable reply email to create a support review when automated proof
is unavailable. A review ID alone never authorizes access.

### Google

Set CC_GOOGLE_CLIENT_ID, CC_GOOGLE_CLIENT_SECRET and an HTTPS CC_GOOGLE_CALLBACK
ending in /v1/auth/google/callback. Register the same URL with Google. Start
with POST /auth/google and a JSON object containing link=false. Navigate to
the resulting URL. The callback returns JSON and secure cookies directly.
The prototype does not yet consume this callback.

For a matching existing email, sign in via email OTP and reauthenticate before
starting with link=true. A third-party address that gets
email_verification_required follows the same email-first path. Explicit linking
requires the matching account email. DELETE /me/google requires fresh proof
and available email sign-in.

## Acceptance and operational limits

Run go test -count=1 ./... with TEST_DATABASE_URL set to an isolated migrated
database. Tests write synthetic accounts and process test deliveries. Never
use a real environment. Tests cover races, time bounds, replacement prompts,
revocation, recovery, Google binding, OTP throttling, protected mutations,
factor enforcement, alerts and a local gateway retry. Live provider sign-off,
support review criteria, key rotation, retention and proxy IP policy are
separate rollout tasks. Staff authorization belongs to M15.

## Render registration profile

Follow the [activation guide](../guides/registration.md). The delivery worker
uses Brevo for staging registration. Resend and the existing gateway remain
separate alternatives. Configure only one. With Brevo the worker passes its
API key only to the fixed HTTPS endpoint. Delivery IDs become idempotency keys,
the subject excludes codes, and the sender is configured by the operator.
Delivery remains transactional and retryable through identity.delivery.
