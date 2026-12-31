# 007 · Separate public destinations from private provider grants

18 December 2026 · Phase 7 implementation defaults

A linked account can expire independently of a public listening destination. Keeping recording attribution in a separate schema lets an artist submit manually during an outage and removes any need for provider access in M05 or ranking code.

- Parse exact hosts and resource shapes locally. Rebuilding canonical URLs avoids fetching arbitrary redirects and removes tracking. SoundCloud and Audiomack keys use normalized artist and track slugs until permitted native ID resolution exists. Renames and aliases need review. Apple preserves storefront in the destination while identity uses the track ID.
- A preview creates a short-lived claim. Reserving the unique recording key at confirmation by staff prevents an unverified claim from monopolizing another song's recording. The reservation survives link removal. Reassignment requires future audited administrative resolution. A report alone cannot hide a song.
- Use separate YouTube authorization with read-only scope and PKCE. A digest and single-use verifier bind the flow to the authenticated artist. Commit consumption before network calls, then recheck the account and flow after exchange. AES-GCM associated data binds each credential to the artist and connection. Explicitly reauthorize for continuing access beyond the local 28-day window.
- A dedicated job per authorized link retains one observation. Keep null and zero distinct and record attempt and success times separately. A lease prevents delayed results from overwriting newer work. Job deletion wins over an outstanding response. Disconnect uses a transactional revocation queue to survive outages. A worker outage can delay remote revocation and retention cleanup, so deployment must monitor both.
- The project has no approved live provider environment here. Keep adapters disabled until the checks in the [module guide](../modules/integrations.md) pass. Revisit authenticated SoundCloud access using the [official API guide](https://developers.soundcloud.com/docs/api/guide) when credentials and use permissions are available.
