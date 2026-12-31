import test from "node:test";
import assert from "node:assert/strict";
import { command, correction } from "../src/features/staff/award-model";
import { example } from "../src/features/staff/publication";
test("award commands preserve bigint IDs and limit approval to revocations", () => {
  for (const id of ["01", "0", "9223372036854775808", "1/revoke"])
    assert.throws(() => command("propose", id, "Review", "REV-1", ""));
  const id = "9223372036854775807";
  assert.equal(
    command("approve", id, "Review", "REV-1", example).path,
    "staff/awards/" + id + "/revoke",
  );
  assert.equal(
    command("reconsider", id, "Review", "REV-1", example).approval,
    undefined,
  );
  assert.throws(() => command("approve", id, "Review", "REV-1", ""));
  assert.throws(() => command("reconsider", id, "  ", "REV-1", ""));
});
test("placement corrections preserve the Lagos series and revision", () => {
  const data = {
    kind: "song",
    cadence: "weekly",
    institution: example,
    edition: {
      id: example,
      revision: example,
      starts_at: "2026-12-06T23:00:00Z",
    },
  };
  assert.deepEqual(correction(example, data), {
    kind: "song",
    cadence: "weekly",
    institution: example,
    start: "2026-12-07",
    previous: example,
  });
  assert.throws(() => correction("other", data));
});
