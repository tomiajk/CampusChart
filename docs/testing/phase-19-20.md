# Phase 19.20 media and storage

Follow [local setup](phase-19-2.md). Build with `npm run build` in
`apps/web`, then run these commands from `infrastructure/local`.

- `node stack.mjs --test --production-web --media-only` checks profile
  uploads and orphan artwork removal.
- `node stack.mjs --test --production-web` also checks studio upload,
  review, publication, guest artwork rendering and retention of artwork
  referenced by a revision.

## Image lifecycle

```mermaid
flowchart TD
  Upload --> Decode{Valid image?}
  Decode -->|No| Reject[Reject upload]
  Decode -->|Yes| Private[Private derivative]
  Private -->|Fan| Fan[Save private photo]
  Private -->|Artist or cover| Review[Independent moderator preview]
  Review --> Approve[Approve for owner selection]
  Approve --> Save[Owner saves profile]
  Save --> Public[Serve active artist image]
  Private -->|Cancel or expire| Cleanup[Worker removes files and rows]
  Approve -->|Cancel or expire| Cleanup
  Public -->|Replace, remove or erase account| Cleanup
  Fan -->|Replace, remove or erase account| Cleanup
  Artwork[Song artwork] --> Revision{Referenced by revision?}
  Revision -->|Yes| Retain[Retain original and five sizes]
  Revision -->|No, older than 24 hours| Cleanup
```

## Verification

Use synthetic sessions and canvas PNGs. The browser checks fan privacy,
replacement, artist submission, moderator preview with an audit reference,
explicit owner publication and decoded photo and cover widths. API checks
reject malformed input, early attachment and unauthorized review. Approval
alone must leave the public URL unavailable. Removing a cover must hide it
before cleanup.

The fixture ages rows and advances the deletion deadline in disposable
PostgreSQL. It runs the worker and checks database rows and actual file
counts, including all six objects for each artwork. Only the full run
creates published revisions.

The API and worker share one temporary directory through a transport built
with `localintegration`. It accepts signed requests for the local bucket
and known object paths. The worker can also reach the loopback mail sink.
The stack removes the directory on teardown. This exercises the application's
storage client and cleanup logic. It does not verify cloud credentials,
signature validation by R2, bucket permissions or CDN caching.

See [profile media policy](../modules/profiles-membership.md) and the
[automated scenario](../../infrastructure/local/media.mjs).

Next, see [Phase 19.21 artist administration](phase-19-21.md).
