import test from "node:test";
import assert from "node:assert/strict";
import {
  fake,
  proposal,
  preview,
  status,
  matches,
} from "../src/features/staff/picks";
const item = { id: fake(10), kind: "song" as const, name: "Track" };
test("Lagos placement windows allow seven days with an exclusive future end", () => {
  const now = Date.parse("2026-12-01T00:00Z");
  const propose = (end: string) =>
    proposal(item, " New single ", "2026-12-01T00:00", end, now);
  assert.deepEqual(propose("2026-12-08T00:00"), {
    id: item.id,
    kind: item.kind,
    reason: "New single",
    start: "2026-12-01T00:00:00+01:00",
    end: "2026-12-08T00:00:00+01:00",
  });
  for (const end of [
    "2026-12-01T00:00",
    "2026-12-01T01:00",
    "2026-12-08T00:01",
  ])
    assert.throws(() => propose(end));
});
test("review requires a distinct editor and expires at the end", () => {
  const p = preview.parse({
    ...item,
    target: fake(9),
    author: fake(1),
    reviewer: fake(2),
    approved_at: "2026-11-30T00:00:00Z",
    reason: "Review",
    starts_at: "2026-12-01T00:00:00Z",
    ends_at: "2026-12-02T00:00:00Z",
  });
  assert.throws(() => preview.parse({ ...p, reviewer: p.author }));
  assert.equal(status(p, Date.parse(p.starts_at) - 1), "Scheduled");
  assert.equal(status(p, Date.parse(p.starts_at)), "Approved window open");
  assert.equal(status(p, Date.parse(p.ends_at)), "Expired");
});
test("target selection excludes restricted and unrelated search hits", () => {
  assert.equal(
    matches(
      {
        items: [
          item,
          { ...item, restricted: true },
          { ...item, kind: "artist" },
        ],
        next_cursor: "",
      },
      "song",
    ).rows.length,
    1,
  );
});
