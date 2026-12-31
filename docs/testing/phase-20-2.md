# Interactive staging acceptance · 31 December 2026

Scope is synthetic staging. See the [decision](../decisions/phase-20-2-synthetic-staging.md)
and [runbook](../guides/staging.md). No automated scenario targets Render.

- Go vet and package tests passed. The parser reported 161 paths and 189
  operations. Production web build and 59 web tests passed.
- From infrastructure/local, run `node stack.mjs --interactive` after building
  the web app. Chrome passed through the production proxy to Go with a
  disposable PostgreSQL 17 cluster. Two seed applications produced two
  editions, both worker runs completed, and separate artist and fan browsers
  persisted profiles and a follow. Recap, block and mute reads, a generated
  image upload, origin rejection, refresh, duplicate demo denial, logout
  and post-logout denial passed.
- The wider `node stack.mjs --test --production-web` run passed onboarding,
  releases, provider simulations, engagement, ranking, awards, discovery,
  notifications, analytics, moderation and appeals. A subsequent staff
  click timed out. Repeating with --staff-only passed. The remaining
  --membership-only, --media-only, --artist-admin-only and --sharing-only
  runs passed independently. The combined run did not pass uninterrupted.
- Render migration logs confirmed the synthetic fixture transaction.
  The homepage reported 200 with a demo label. The directory returned two
  editions and 59 public flags including identity.demo. Worker logs showed
  several complete batches after the notification timeout fix.
- No shared staff login or real OTP delivery is supplied. Real email, SMS,
  Google, provider account credentials, outbound notification mail and R2
  are outside this acceptance. No production sign-off or Linux race result
  is implied. No external provider activity contributes to ranking.
