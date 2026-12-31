import test from "node:test";
import assert from "node:assert/strict";
import { actions, needsApproval, type Case } from "../src/features/staff/model";

const item: Case = {
  id: "00000000-0000-4000-8000-000000000001",
  version: 1,
  kind: "song",
  target: "fixture",
  revision: "2",
  category: "rights",
  assigned_to_me: true,
  state: "investigating",
  due: "2099-01-01T00:00:00Z",
  reports: null,
  responses: null,
  history: null,
  decisions: null,
};
test("review actions respect assignment, independence and appeal state", () => {
  assert.deepEqual(actions({ ...item, assigned_to_me: false }), []);
  assert.deepEqual(actions({ ...item, state: "pending_approval" }), []);
  assert(actions(item).includes("hold"));
  assert(!actions(item).includes("suspend"));
  const original = {
    action: "warn",
    hours: 0,
    issued: "2026-12-20",
    appeal: "Reconsider",
  };
  const appeal = actions({ ...item, decisions: [original] });
  assert(appeal.includes("overturn") && !appeal.includes("hold"));
  assert(
    actions({
      ...item,
      decisions: [original, { ...original, action: "remand", appeal: null }],
    }).includes("warn"),
  );
});
test("only short critical holds skip independent approval", () => {
  const command = {
    version: 1,
    hours: 24,
    action: "hold",
    reason: "test",
  } as const;
  assert(needsApproval(item, command));
  const critical = { ...item, category: "privacy" };
  assert(!needsApproval(critical, command));
  assert(needsApproval(critical, { ...command, hours: 168 }));
  assert(needsApproval(critical, { ...command, action: "remove", hours: 0 }));
});
