# Phase 21 • Frontend regression checks

Run the standalone tests from apps/web after a production build. Use
disposable PostgreSQL for the [verified rehearsal](verified-catalogue.md).

## 21.1 • Public charts

At 320px a stale kind parameter hid published editions and an empty
filtered page provided no way to reset all filters at once. Run
`node tests/live-charts.mjs`. Check an unknown kind displays available
editions. Select a missing kind and follow Show all charts to the current
directory. Check legacy cache cleanup and failure of disconnected reload.

## 21.2 • Fan collections

A failed collection load left the fan looking at an unavailable message.
The engagement run intercepts one library read with HTTP 503. Retry the same
collection in place and check the expected artist appears before opening
the next collection. Preserve the cursor on retry.

## 21.3 • Artist studio

The live Link a track shortcut opened a new draft even for existing songs.
Distinguish profile links from platform versions. Guide first-time artists to
Add song and owners to an existing release. Run node tests/studio.mjs to
check recovery from a failed list and the empty state. Run song-links.mjs
and platforms.mjs under tests for manual versions and profile links.
Keep the demo-only track matcher available in preview.
