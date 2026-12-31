import assert from "node:assert/strict";
import test from "node:test";
import {
  blank,
  editBody,
  phoneNumber,
  profileBody,
} from "../src/features/account/model";
import { request, loginResult } from "../src/services/account";
test("role-specific setup bodies contain only profile fields", () => {
  const school = { id: "campus", name: "University", initials: "UNI" };
  const draft = {
    ...blank(),
    school,
    name: " Ada ",
    genre: " Soul ",
    bio: " Music ",
  };
  assert.equal(phoneNumber("0801 234 5678"), "+2348012345678");
  assert.deepEqual(profileBody("fan", draft, 0), {
    version: 0,
    username: "Ada",
    institution_id: "campus",
  });
  assert.deepEqual(profileBody("artist", draft, 0).details, {
    primary_genre: "Soul",
    biography: "Music",
  });
  assert.throws(() => profileBody("artist", blank(), 0));
});
test("identity writes stay same-origin, uncached and preserve leading zeroes", async (t) => {
  t.mock.method(global, "fetch", async (path: string, init: RequestInit) => {
    assert.equal(path, "/v1/auth/verify");
    assert.equal(init.credentials, "same-origin");
    assert.equal(init.cache, "no-store");
    assert.equal(init.redirect, "error");
    assert.equal(new Headers(init.headers).get("X-CC-Request"), "1");
    assert.equal(JSON.parse(String(init.body)).code, "012345");
    return Response.json({ next: "factor", proof: "fixture" }, { status: 202 });
  });
  assert.ok(
    loginResult.safeParse(
      await request("auth/verify", "POST", { code: "012345" }),
    ).success,
  );
  assert.equal(loginResult.safeParse({ proof: "fixture" }).success, false);
});
test("rate limiting never echoes upstream private information", async (t) => {
  t.mock.method(global, "fetch", async () =>
    Response.json({ detail: "secret" }, { status: 429 }),
  );
  await assert.rejects(
    request("auth/challenges", "POST", {}),
    /Too many attempts/,
  );
});
test("owner edits use current versions and keep transfers separate", () => {
  const p = {
    version: 4,
    name: "Ada",
    campus: "A",
    genre: "Soul",
    role: "artist" as const,
    bio: "",
  };
  assert.deepEqual(editBody(p, { ...p, campus: "B", bio: " Bio " }), {
    version: 4,
    username: "Ada",
    details: { primary_genre: "Soul", biography: "Bio" },
  });
  const fan = { ...p, role: "fan" as const };
  assert.equal(editBody(fan, { ...fan, campus: "B" }).institution_id, "B");
  assert.throws(() => editBody(p, fan));
  assert.throws(() => editBody({ ...p, version: 0 }, p));
});

test("approval IDs are limited to suspension and award revocation", async (t) => {
  const approval = "ca9e6190-9fd7-4dc1-b87c-046850187a72";
  const artist = "admin/artists/aee59443-5cbb-4db3-a023-b02814797511";
  const headers: Headers[] = [];
  t.mock.method(global, "fetch", async (_path: string, init: RequestInit) => {
    headers.push(new Headers(init.headers));
    return new Response(null, { status: 204 });
  });
  for (const [path, method, action] of [
    [artist, "PATCH", "suspend"],
    ["staff/awards/1/revoke", "POST", "revoke"],
    [artist, "PATCH", "reinstate"],
    [artist, "POST", "suspend"],
    ["me/profiles/artist", "PATCH", "suspend"],
  ]) {
    await request(path, method, { action }, undefined, "CASE-1921", approval);
  }
  assert.deepEqual(
    headers.map((h) => h.get("X-CC-Approval")),
    [approval, approval, null, null, null],
  );
  assert.equal(headers[0].get("X-CC-Reason"), "CASE-1921");
  assert.equal(headers[4].get("X-CC-Reason"), null);
});
