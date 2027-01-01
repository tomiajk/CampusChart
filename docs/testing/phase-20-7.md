# Phase 20.7 • Artist verification and release review

Apply migration 034 before rolling out the API and web images. The verified
profile uses profiles.artist, staff.access, music.review, music.submissions
and music.scheduling. The existing [private storage setup](phase-20-4.md)
is required for uploading and inspecting actual covers.

Run from infrastructure/local with a built web app and disposable PostgreSQL.

- node stack.mjs --test --production-web --registration --founder checks
  the account link, live dashboard grant and fan exclusion.
- node stack.mjs --test --production-web --artist-admin-only checks application,
  duplicate submission, queue permissions, decline and resubmission, public
  badge, stale edits, suspension, independent approval and reinstatement.
- node stack.mjs --test --production-web --media-only --with-release checks
  artist onboarding, private cover inspection, scheduling and cancellation,
  publication, archiving, restoration and object retention.

The artist requests review at /account/verification after updating their
public profile and linked accounts. At /staff/artists a separate moderator
checks the oldest 50 requests, opens a public profile and records a reference
when verifying or declining. At /staff/submissions a music reviewer inspects
the frozen revision, credits and artwork. A badge grants no release rights.
The local mail and storage substitutes do not establish live provider access.
