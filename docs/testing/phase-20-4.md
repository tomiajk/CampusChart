# Phase 20.4 • Verified account media

Use a dedicated private Standard R2 bucket for staging. Keep public access
off. The API signs S3 requests, so the browser needs no bucket credentials
or R2 CORS configuration. Avoid automatic object expiry because artwork
can remain referenced by released revisions.

1. Create `campuschart-staging-media` and issue an Object Read & Write
   [R2 token](https://developers.cloudflare.com/r2/api/tokens/) restricted to this bucket.
2. On the verified Render API only, set `CC_R2_BUCKET_URL` to the HTTPS S3
   endpoint followed by `/campuschart-staging-media` without a trailing slash.
   Set `CC_R2_ACCESS_KEY` and `CC_R2_SECRET_KEY` to its Access Key ID and
   Secret Access Key. Save and deploy. The worker inherits these settings.
3. Check worker completion and both media capabilities at `/v1/capabilities`.
   These confirm configuration only. Successful object writes require valid
   bucket permissions. Check normal usage for storage errors.

Removing the settings and redeploying disables both capabilities and pauses
object cleanup. Preserve the bucket and restore the same URL when resuming.
The synthetic demo uses separate storage.

## Disposable verification

Build the web app with `npm.cmd run build --prefix apps/web`. From
`infrastructure/local`, run `node stack.mjs --registration --with-media`
and repeat without `--with-media` to check disabled capabilities.
The rehearsal uses Chrome, the production Next proxy, verified role grants,
temporary PostgreSQL, a local mail receiver and a local signed-request
storage substitute. It makes no Cloudflare requests.

Check fan photo cropping, replacement and privacy, invalid uploads, artist
image review and publication, six song artwork objects, discarded and expired
objects, deletion notification and repeated cleanup after account erasure.
Run `node stack.mjs --test --production-web --media-only --with-release` for retention of artwork attached to releases.
