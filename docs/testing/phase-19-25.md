# Phase 19.25 history and library controls

Follow [local setup](phase-19-2.md). Build with `npm run build` from
`apps/web`, then run `node stack.mjs --test --production-web` from
`infrastructure/local`. Add `--charts-only` for the shorter chart,
discovery, search and library scenario. The full suite also exercises
recent views and outbound history with an onboarded fan.

## What changes

```mermaid
flowchart TD
  User[Signed-in fan] --> Activity[My activity]
  Activity --> Row[Remove one visit or link opening by history ID]
  Activity --> Category[Clear the selected category]
  User --> Explore
  Explore --> Search[Remove one search by history ID]
  Explore --> Reset[Restore hidden suggestions]
  User --> Library[Open a collection]
  Library --> Choose[Select up to 30 items on this page]
  Choose --> Confirm{Confirm removal?}
  Confirm -->|No| Keep[Keep the collection unchanged]
  Confirm -->|Yes| Batch[Remove selected relationships in one transaction]
  Batch -->|Rejected| Keep
  Batch -->|Committed| Reload[Reload the first page]
```

## Acceptance checks

- In [fan engagement](../../infrastructure/local/engagement.mjs), remove a
  single view and a single outbound entry. Compare the remaining history
  IDs and check the other category. Clear each category and verify the
  library and daily deduplication records survive.
- In [Explore](../../infrastructure/local/explore.mjs), hide a recommendation,
  undo it, hide it again and reload before restoring all hidden suggestions.
  Save the same search twice and verify it has a new ID and a single row.
  Remove that row, reload and verify the unrelated query survives.
- Save three songs, select two, cancel and check the original list. Confirm
  the same selection and verify the remaining song and artist follows.
- The [PostgreSQL tests](../../apps/api/tests/integration/engagement_test.go)
  check ownership and category boundaries, mandatory confirmation, rejection
  above 30 items and rollback when a selection contains an invalid item.

See [engagement policy](../modules/engagement.md).
