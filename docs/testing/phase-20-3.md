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
