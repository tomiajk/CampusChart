import test from "node:test";
import assert from "node:assert/strict";
import {
  examples,
  command,
  competing,
  destination,
  simulate,
  choices,
} from "../src/features/staff/claim-model";
const rows = examples(),
  [a, b, c] = rows;
test("competition requires the same provider and recording on another song", () => {
  assert.deepEqual(
    competing(
      [...rows, { ...b, song: a.song }, { ...b, provider: "spotify" }],
      a,
    ),
    [b],
  );
  assert.equal(
    destination({
      ...a,
      url: "https://music.youtube.com/watch?v=" + a.recording,
    })?.includes("music.youtube"),
    true,
  );
  assert.equal(
    destination({
      ...a,
      url: "https://www.youtube.com.evil.test/watch?v=" + a.recording,
    }),
    undefined,
  );
  assert.equal(destination({ ...a, recording: "different00" }), undefined);
  assert.equal(destination(c), c.url);
});
test("all decisions send only the current version, action and owner feedback", () => {
  for (const choice of Object.keys(choices))
    assert.deepEqual(command(b, choice, " Check details ", "CASE-5").body, {
      version: b.version,
      decision: choice,
      reason: "Check details",
    });
  assert.throws(() => command(a, "confirmed", " ", "CASE-5"));
  assert.throws(() => command(a, "unknown", "Review", "CASE-5"));
  assert.throws(() =>
    command(
      { ...a, url: "https://example.org" },
      "confirmed",
      "Review",
      "CASE-5",
    ),
  );
});
test("a preview decision resolves only the selected reports", () => {
  const next = simulate(rows, c, "disputed");
  assert.equal(next[2].version, c.version + 1);
  assert.deepEqual(next[2].reports, []);
  assert.deepEqual(next[1], b);
  assert.ok(!simulate(rows, c, "revoked").includes(c));
});
