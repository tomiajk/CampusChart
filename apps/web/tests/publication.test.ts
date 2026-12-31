import test from "node:test";
import assert from "node:assert/strict";
import {
  draft,
  ready,
  proposal,
  example,
  preview,
} from "../src/features/staff/publication";
const base = { kind: "song", cadence: "weekly", start: "2026-12-07" };
test("Lagos periods respect calendar boundaries and the ingestion allowance", () => {
  for (const [cadence, start, cutoff] of [
    ["weekly", "2026-12-07", "2026-12-13T23:30Z"],
    ["monthly", "2024-02-01", "2024-03-01T01:00Z"],
    ["yearly", "2024-01-01", "2025-01-01T05:00Z"],
  ]) {
    const d = draft.parse({ ...base, cadence, start });
    assert.ok(ready(d, Date.parse(cutoff)));
    assert.ok(!ready(d, Date.parse(cutoff) - 1));
  }
  assert.throws(() => draft.parse({ ...base, start: "2026-12-08" }));
});
test("correction fields are paired and private references stay outside the draft", () => {
  assert.throws(() => draft.parse({ ...base, previous: example }));
  assert.throws(() => draft.parse({ ...base, reason: "Updated" }));
  assert.deepEqual(draft.parse({ ...base, reference: "REV-123" }), base);
  assert.equal(
    draft.parse({ ...base, previous: example, reason: " Fixed " }).reason,
    "Fixed",
  );
});
test("review rejects malformed evidence", () => {
  const p = preview();
  assert.deepEqual(proposal.parse(p), p);
  assert.throws(() => proposal.parse({ ...p, checksum: "bad" }));
  assert.throws(() =>
    proposal.parse({ ...p, candidates: [{ ...p.candidates[0], units: 1.5 }] }),
  );
});
