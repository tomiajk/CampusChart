# Phase 20.3 registration verification

31 December 2026 · Application revision db816e9 · Provider activation pending

Run go vet ./... and go test ./... in apps/api. Run npm test and npm run
build in apps/web. From infrastructure/local run node stack.mjs --registration.
The harness creates a temporary PostgreSQL 17 cluster, local HTTPS inbox and
Chrome profile. It runs the delivery worker against the isolated sink and
the browser against the production Next.js proxy. Never point it at Render.

| Check | Outcome |
| --- | --- |
| Go vet, Go suite, production build and 59 web tests | Passed |
| Anonymous profile denial, registration, OTP delivery and verification, refresh, logout and revoked access | Passed locally |
| Google authorization URL, PKCE method, web redirect, secure state cookie, forged-state rejection and cookie removal | Passed locally |
| New and returning Google subject, disabled signup, binding collision, unverified third-party domain, explicit linking and unlinking | Passed against disposable PostgreSQL with a simulated Google provider |
| Email formatting, fixed Resend endpoint and retry contract | Local tests passed, no external delivery |
| Render frontend, API and demo worker | Deployed, migration log confirmed separate account database, migration service suspended |
| Live email receipt and Google consent, code exchange and token verification | Not exercised. Credentials and controlled provider accounts required |

See the [activation guide](../guides/registration.md). Demo mode remains
active. Do not mark registration accepted based on deployment health alone.

## 1 January 2027 · Brevo and Google

The registration rehearsal now sends the Brevo envelope to a loopback-only
HTTPS inbox through the localintegration build. This substitutes only the
transport and preserves the worker payload. Chrome completed signup, OTP
verification, refresh and logout. The sink checked the sender, recipient,
authentication header, UUID and absence of the OTP in the subject.
The database-backed identity suite passed temporary failure and duplicate
acknowledgement with a stable delivery UUID. Google tests used a simulated
provider for successful account creation and repeat login, and Chrome's
request context verified rejection of forged callback state. Actual Brevo
inbox delivery and Google consent remain unverified. No automated scenario
was run against Render.

## 1 January 2027 · Verified mode rollout

Both Render services reported live on de9c201. API and web readiness
returned 204 and the sign-up page returned 200 without the demo banner.
Both capability endpoints advertised identity.signup, identity.email,
identity.google and identity.recovery without identity.demo. Worker batches
completed after activation. The deployment operator suspended the earlier
migration service after provisioning the separate database.

Go tests, localintegration transport checks and the registration browser
rehearsal passed again on disposable PostgreSQL. These results do not
establish real inbox receipt, Google consent or a successful live callback.
