import assert from "node:assert/strict";
import test from "node:test";
import {
  examples,
  lookup,
  verifiedAccount,
} from "../src/features/staff/support-model";
const [a, b] = examples;
test("support binds a strictly masked contact to the requested account", () => {
  assert.deepEqual(verifiedAccount(a, a.id), a);
  for (const row of [
    b,
    { ...a, email: "private@example.org" },
    { ...a, email: "abc***@***" },
    { ...a, phone: "private" },
    { ...a, created_at: "invalid" },
  ])
    assert.throws(
      () => verifiedAccount(row, a.id),
      /Unverified account response/,
    );
});
test("support accepts opaque case references and canonical account IDs only", () => {
  const id = "ABCDEF00-0000-4000-8000-000000000101";
  assert.equal(
    lookup.parse({ id, reference: "CASE_21-4" }).id,
    id.toLowerCase(),
  );
  for (const reference of [
    "",
    "A1",
    "21-4",
    "me@example.org",
    "CASE 123",
    "x".repeat(81),
  ])
    assert.throws(() => lookup.parse({ id, reference }));
  assert.throws(() => lookup.parse({ id: "../account", reference: "ABC" }));
});
