import test from "node:test";
import assert from "node:assert/strict";
import {
  choices,
  decision,
  target,
  windowFor,
  run,
} from "../src/features/staff/ranking-model";
test("Lagos cutoffs stay within aligned, covered windows", () => {
  const now = Date.parse("2026-12-09T00:00Z");
  assert.equal(
    windowFor("2026-12-07", "weekly", "2026-12-08T12:15", now).cutoff,
    "2026-12-08T11:15:00.000Z",
  );
  for (const cutoff of ["", "2026-12-07T00:00", "2026-12-10T00:00"])
    assert.throws(() => windowFor("2026-12-07", "weekly", cutoff, now));
  assert.throws(() => windowFor("2026-12-02", "monthly", "", now));
});
test("canonical event IDs retain precision and decisions require evidence", () => {
  const t = target.parse({ kind: "event", subject: "9223372036854775807" });
  for (const subject of ["0", "01", "9223372036854775808"])
    assert.throws(() => target.parse({ ...t, subject }));
  assert.equal(decision({ ...t, rows: [] }, "pending", "check").previous, 0);
  assert.throws(() => decision({ ...t, rows: [] }, "pending", " "));
  assert.ok(!choices().includes("restored"));
  assert.ok(!choices("flagged").includes("eligible"));
  assert.ok(choices("flagged").includes("restored"));
  assert.throws(() => run.parse({ state: "completed" }));
});
