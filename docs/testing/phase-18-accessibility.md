# Phase 18.27 · Responsive design and accessibility audit

21 December 2026 · Baseline `2c94091` · [Phase 18 checks](phase-18.md)

## Coverage

Use Node 22 or 24 and Chrome. From `apps/web`, run `npm ci`, `npm test`
and `npm run build` before these existing CI commands.

| Command | What it checks |
| --- | --- |
| `node tests/completeness.mjs` | Guest, fan, artist and staff preview inventory across 44 route patterns. Each loaded page is resized to 320, 768 and 1280 CSS pixels at 800 pixels high. |
| `node tests/browser.mjs` | Configured edition fixture at the same three widths. Chart keyboard and navigation checks at 320, 390 and 1280 pixels. |
| `node tests/staff.mjs` | Staff navigation and moderation at 320, 390 and 1280 pixels, with emulated touch on the two narrow layouts. |

Set `CC_SCREEN=1` for local chart and staff screenshots in `.next`.
The [shared audit](../../apps/web/tests/accessibility.mjs) runs axe-core in
the test browser only. It checks reported violations under WCAG 2.0 and
2.1 A/AA and 2.2 AA tags, measures visible native controls and checks
document width. The direct 24 × 24 CSS pixel check also flags controls
that might qualify for spacing exceptions. It is a project regression
check, not a conformance determination.

## Findings and changes

| Area | Observation | Verification |
| --- | --- | --- |
| Chart controls | Nine preview rows placed a profile link inside a disclosure. Some names had a 16-pixel target height. Rank and Move ran together at 320 pixels. | Tab from the name to the separate labelled disclosure. Space toggles history. Shift+Tab returns to the name. Column labels fit their grid cells. The artwork retains its square footprint. |
| Navigation | The header and 18 staff links preceded the active task. On phones the staff menu wrapped over many lines. | Skip to content and skip staff navigation move focus past each group. The narrow staff row scrolls locally. Reverse Tab reveals the last link and a touch tap opens Cases. |
| Focus and labels | Page-wide focus styling was inconsistent. The date and campus chart links had different spoken and visible labels. | Visible keyboard outlines, date included in the history button name and visible link wording included in campus names. Enter opens Filters, Tab reaches search and Escape returns focus. |
| Contrast | Fan collection counts measured 2.9 to 1 and the destructive settings action 2.5 to 1 on dark backgrounds. | Use light surfaces for inactive collections and the destructive action. Keep selected collections dark with light text. Recheck both fan and artist fixtures. |
| Touch and reflow | Small account links, search inputs, checkboxes and history bars fell below the project target. The initial sample had no page-wide overflow. | Enlarge targets and allow the history plot to scroll locally with the latest edition visible first. Keep document width within the viewport. |

## Remaining manual coverage

The scan samples rendered states. It does not open every dialog, test every
keyboard path or resolve axe findings marked incomplete. Before release,
check VoiceOver and TalkBack reading order, real-device safe areas and
touch accuracy, 200% text zoom, forced colors and contrast over variable
artwork. Exercise long names and validation messages, verify focus stays
above the fixed navigation and confirm the final item in each scrolling
region can be reached without dragging. No live accounts are required.
