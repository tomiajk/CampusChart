import test from "node:test";
import assert from "node:assert/strict";
import { decision, examples } from "../src/features/staff/submission-model";
const [song, started, noArt] = examples();
test("release decisions bind the version and require inspection or an actionable reason", () => {
  assert.deepEqual(decision(song, "start", "", "", false), { version: 3 });
  assert.throws(() => decision(started, "start", "", "", true));
  assert.throws(() => decision(song, "approve", "", "", false));
  assert.throws(() => decision(noArt, "approve", "", "", true));
  assert.deepEqual(decision(song, "approve", "ignored", "", true), {
    version: 3,
    decision: "approve",
  });
  for (const kind of ["changes_requested", "rejected"]) {
    assert.throws(() => decision(song, kind, " ", "", false));
    assert.deepEqual(decision(song, kind, " Fix credits ", "unused", false), {
      version: 3,
      decision: kind,
      reason: "Fix credits",
    });
  }
});
test("Lagos schedules use a future instant within 180 days", () => {
  const now = Date.parse("2026-12-01T00:00:00Z");
  const schedule = (time: string) =>
    decision(song, "schedule", "", time, true, now);
  assert.deepEqual(schedule("2026-12-02T01:30"), {
    version: 3,
    decision: "approve",
    publish_at: "2026-12-02T00:30:00.000Z",
  });
  for (const time of ["", "2026-12-01T01:00", "2027-06-01T01:00"])
    assert.throws(() => schedule(time));
});
