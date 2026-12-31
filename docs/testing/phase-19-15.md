# Phase 19.15 offline chart isolation

Continue with [authenticator enrollment and privileged access](phase-19-16.md).

Use the [local stack prerequisites](phase-19-2.md). Run `npm run build`
from `apps/web` first, then run the following from `infrastructure/local`.

```sh
node stack.mjs --test --production-web --charts-only
```

Omit `--charts-only` for the complete suite. Rebuild after changing web
code. The flag starts the existing Next.js production build against the
local API. Normal development mode skips service worker registration.
Chrome receives a public key exception for the disposable TLS certificate
during this run. No certificate is installed in the operating system.

```mermaid
sequenceDiagram
    Browser->>API: Read synthetic private profile
    Browser->>Web: Open independently published song edition
    Web->>Browser: Save public display rows
    Browser->>API: Log out and confirm profile denial
    Browser->>Worker: Navigate offline in a fresh tab
    Worker->>Browser: Return offline reader for edition
    Browser->>Browser: Verify private routes fail and clear rows
    Browser->>API: Reconnect and verify library denial
```

The browser context starts empty. Cache Storage must contain only
`/offline.html`. The local storage snapshot must contain the canonical
edition path, title, timestamp and three expected public rows. The test
checks for the fixture email, username, account ID, session token and
query marker without printing them. Private page and API navigations must
fail with a disconnected network error. Public chart rows are shared on
the device until cleared or expired.

Run `node tests/offline.mjs` from `apps/web` for complementary fixture
checks including eviction, expiry, accessibility and blocked storage.
