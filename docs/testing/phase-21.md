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

## Gold record interface

From apps/web build with npm run build. Regenerate square brand layouts
from the supplied JPEG with node tests/render-brand.mjs when the logo changes.
The browser uses the small PNGs. The full source is not a header download.

- Run node tests/record.mjs for empty charts, both 404 paths, following,
  reduced motion and the administrator account through return to Charts.
- Run node tests/completeness.mjs to check preview routes, reachable links,
  minimum control dimensions and axe findings at 320, 768 and 1280 pixels.
  Use live-charts.mjs for official edition coverage.
- Run staff.mjs, administration.mjs, operations.mjs, publication.mjs and
  ranking.mjs under tests for the grouped workspace menu and role workflows.
  Verify keyboard focus, Escape and touch. Role-specific writes remain
  protected independently of menu visibility.
- Run platforms.mjs and song-links.mjs for public profile URLs, provider
  consent and version management. Provider marks come from Simple Icons.

## Profile and interaction checks — 2027-01-02

Use a local production build in apps/web and disposable fixtures only.

- Run record.mjs for the animated account wait, reduced motion, absence of
  administrator tabs and return to public charts through Workspace menu.
- Run live-charts.mjs and the local registration catalogue rehearsal for
  exclusive Artists/Songs selection, nationwide and campus editions.
- Run onboarding.mjs for code-entry focus, adjacent verification actions,
  keyboard crop, saved profile and cover, and sign-out. The local media
  scenario additionally drags a zoomed image before saving the resulting JPEG.
- Run notifications.mjs and the disposable notifications-only stack to
  check both sources in one timeline, distinct read boundaries, combined
  counts, updates from another session and session expiry.

## Public and access layouts — 2027-01-02

- Check sign-in and sign-up at 320, 390 and 1280 pixels with onboarding.mjs.
  Browse charts stays in the header. On narrow screens its icon retains
  the accessible name. Recovery and registration share a row.
- Run moderation.mjs for the artist portrait beside the name and both
  reporting flows. Run the disposable media-only stack for the public
  cover, portrait placement and decoded image sizes.
- Run browser.mjs for distinct campus colours and waveform shapes.
  Filtering and reopening a campus must preserve its appearance.
