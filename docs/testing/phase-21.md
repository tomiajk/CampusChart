# Phase 21 • Frontend regression checks

Run the standalone tests from apps/web after a production build. Use
disposable PostgreSQL for the [verified rehearsal](verified-catalogue.md).

## 21.1 • Public charts

At 320px a stale kind parameter hid published editions and an empty
filtered page provided no way to reset all filters at once. Run
`node tests/live-charts.mjs`. Check an unknown kind displays available
editions. Select a missing kind and follow Show all charts to the current
directory. Check legacy cache cleanup and failure of disconnected reload.
