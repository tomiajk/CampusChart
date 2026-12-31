# Phase 19.2 local connectivity

[Phase 19.3](phase-19-3.md) extends this baseline with live account and
profile modules. The identity-only results below describe the original run.

From the repository root on Windows with Node 24, Go 1.25, Git for
Windows (OpenSSL) and Chrome, use PowerShell.

```powershell
npm ci --prefix apps/web
Set-Location infrastructure/local
npm ci
npm test
npm start
```

Use a separate browser profile and visit https://127.0.0.1:8443/sign-up.
The certificate is fresh and self-signed. Accept it only for this test
origin. Never install it as a system root. Use fictional addresses only.
Read the six-digit code in the local terminal during interactive runs.
Avoid sharing that terminal or recording it. Stop with Ctrl+C.
Run one stack at a time and stop other Next dev processes in this checkout.
Use a clean checkout without web .env overrides.

```mermaid
flowchart LR
  Browser -->|HTTPS 8443| Proxy
  Proxy -->|/v1 and /health| API[Go API]
  Proxy -->|pages and assets| Next[Next dev]
  Next -->|CC_API_ORIGIN| API
  API -->|cc_api| DB[(PostgreSQL 17 55432)]
  Worker -->|cc_worker| DB
  Worker -->|HTTPS dynamic port| Sink[In-memory inbox]
```

All listeners use IPv4 loopback. API, Next and delivery ports are selected at startup.
Chrome tests also use a dynamic HTTPS port. Interactive use retains 8443. A fresh temporary cluster runs the embedded
migration set through 032 as owner. Runtime logins have separate identity
permissions and read the migration ledger. No existing database URL is used.
The worker processes one batch at a time. Only the localintegration build
trusts the temporary sink certificate. Normal teardown removes the temporary
directory. Forced termination can leave cc-local-* directories in TEMP.

The Chrome test checks both health routes, public discovery, email signup,
delivery, secure HttpOnly SameSite=Lax cookies, reload, device list, refresh
rotation and logout followed by denied access. Browser certificate exceptions
are scoped to the disposable test context. The test also simulates empty, partial, failed and restored discovery responses.
The server still authorizes requests.
The sign-in and signup forms rediscover public methods on focus. Discovery
failure leaves live methods disabled. Unconfigured web previews remain separate.

This is the identity connectivity baseline. Profile completion, object storage,
external providers, staff access and other optional modules stay disabled.
The proxy forwards the same-origin Next development WebSocket for hydration.
No endpoint, schema or production trust settings changed.

## Verification on 2026-12-27

Chrome passed the identity flow and discovery checks on Windows. The account
page also made unmatched GET requests (404) with the identity-only module
set. A successful session check does not establish profile availability.
Account creation requires ranking.account_state reads and ranking.status
inserts via the migration 010 trigger. Security events can also insert into
notifications.notice through migration 016. Keep these grants separate
from public module switches.
