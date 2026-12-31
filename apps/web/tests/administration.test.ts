import assert from "node:assert/strict";
import test from "node:test";
import {
  proposal,
  reference,
  endpoint,
  event,
} from "../src/features/staff/access";
const id = "00000000-0000-4000-8000-000000000011";
const input = {
  account_id: id,
  role: "owner",
  minutes: 0,
  version: 0,
  scope: "*",
};
test("only eligible roles take a resource scope and owners never expire", () => {
  assert(proposal.safeParse(input).success);
  for (const invalid of [
    { scope: id },
    { minutes: 1 },
    { version: -1 },
    { role: "auditor", scope: id },
    { role: "music", minutes: 61 },
  ])
    assert(!proposal.safeParse({ ...input, ...invalid }).success);
  assert(
    proposal.safeParse({ ...input, role: "music", scope: id, minutes: 60 })
      .success,
  );
});
test("business references and invitation paths reject invalid input", () => {
  assert.equal(endpoint("accept", id), "invitations/" + id + "/accept");
  assert.throws(() => endpoint("approve", "../admin"));
  assert(reference.safeParse("CASE-127").success);
  for (const ref of ["email@example.com", "123456", "CASE 1", "CASE-1\nOther"])
    assert(!reference.safeParse(ref).success);
});
test("redacted audit rendering only accepts known fields", () => {
  const result = event.parse({
    id: 1,
    actor: id,
    environment: "preview",
    role: "support",
    operation: "lookup",
    target: id,
    reason: "CASE-123",
    request_id: "sample",
    outcome: 200,
    high_impact: true,
    occurred_at: "2026-12-20",
    sensitive: "must not render",
  });
  assert(!("sensitive" in result));
});
