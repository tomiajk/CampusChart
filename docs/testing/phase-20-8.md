# Phase 20.8 • Media storage and release approval

Follow the [private bucket setup](phase-20-4.md). No schema or HTTP contract
change is required. Check the API deployment log for "R2 bucket access confirmed".
A warning means the signed HeadBucket request failed. Check the endpoint,
bucket name, credentials and bucket scope. Keep the bucket private.
A successful check does not establish PUT or DELETE permission.

## Disposable verification

Build the web app and run these commands sequentially from infrastructure/local.
Use the local harness only. It isolates signed requests in a temporary directory.

```sh
node stack.mjs --test --production-web --media-only --with-release
node stack.mjs --test --production-web --registration --with-media --founder
```

Check profile media, artwork retention and cleanup. A separate reviewer must
start review, inspect the private image and schedule the release. Check that
the artist cannot use staff inspection, and public artwork stays unavailable
until publication. Cancel, resubmit, approve and run the worker. Decode all
five JPEG sizes. Archive must hide the artwork and restore must return the
same bytes. Use normal authorized publishing activity to confirm cloud writes.
