import assert from "node:assert/strict";
import test from "node:test";
import {
  command,
  incidents,
  alerts,
} from "../src/features/staff/operations-model";
test("only valid lease attempts and safe alert identifiers are submitted", () => {
  assert.deepEqual(command({ type: "retry", notice: 45, attempts: 3 }), {
    path: "operations/mail/45/retry",
    method: "POST",
    body: { attempt: 3 },
  });
  for (const attempts of [0, 6, 1.5])
    assert.throws(() => command({ type: "retry", notice: 45, attempts }));
  assert.throws(() =>
    command({ type: "review", id: Number.MAX_SAFE_INTEGER + 1 }),
  );
  assert.throws(() => command({ type: "open", severity: 5 }));
  const alert = alerts.parse({
    items: [
      {
        id: 5,
        kind: "security",
        created_at: "2026-12-20T00:00:00Z",
        account: "private",
      },
    ],
  }).items[0];
  assert(!("account" in alert));
});
test("an incident advances one versioned step and stops at closure", () => {
  const id = "00000000-0000-4000-8000-000000000021";
  const row = incidents.parse({
    items: [
      {
        id,
        owner: id,
        version: 2,
        severity: 1,
        state: "contained",
        created_at: "2026-12-20T00:00:00Z",
        timeline: null,
      },
    ],
  }).items[0];
  assert.deepEqual(command({ type: "advance", row }), {
    method: "PATCH",
    path: "incidents/" + id,
    body: { version: 2, state: "restored" },
  });
  assert.throws(() =>
    command({ type: "advance", row: { ...row, state: "closed" } }),
  );
});
