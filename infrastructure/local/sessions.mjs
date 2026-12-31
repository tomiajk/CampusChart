import assert from "node:assert/strict";

async function expire(admin, email, revoke = false) {
  const result = await admin.query(
    `update identity.session s set access_until=now(),
 revoked_at=case when $2 then now() else null end
 from identity.account a where a.id=s.account_id and a.email=$1 and s.revoked_at is null`,
    [email, revoke],
  );
  assert.equal(result.rowCount, 1);
}
export async function checkRecovery({ page, origin, admin, cookies, call }) {
  const ctx = page.context();
  const before = await cookies();
  await expire(admin, "fan@example.com");
  const fallback = await ctx.newPage();
  await fallback.addInitScript(() =>
    Object.defineProperty(navigator, "locks", { value: undefined }),
  );
  const attempts = [];
  const observe = (r) => {
    if (r.url() === origin + "/v1/auth/refresh") attempts.push(r.status());
  };
  ctx.on("response", observe);
  await fallback.goto(origin + "/account");
  await fallback.waitForURL(origin + "/sign-in");
  await fallback.close();
  assert.deepEqual(attempts, []);
  assert.ok(before === (await cookies()));
  const other = await ctx.newPage();
  try {
    await Promise.all(
      [page, other].map(async (tab) => {
        await tab.goto(origin + "/account");
        await tab
          .getByRole("heading", { name: "Local Fan", exact: true })
          .waitFor();
      }),
    );
    assert.deepEqual(attempts, [200]);
    assert.ok(before !== (await cookies()));
    const follows = await call("/v1/me/library?action=follow&type=artist", 200);
    assert.ok(follows.items.some((item) => item.name === "Local Artist"));
  } finally {
    ctx.off("response", observe);
    await other.close();
  }
  await page.goto(origin + "/v1/capabilities");
  console.log(
    "No-lock sign-in fallback, two-tab rotation and persisted follows passed",
  );
}
export async function checkRevocation({ page, origin, admin, call }) {
  await page.goto(origin + "/v1/capabilities");
  await expire(admin, "artist@example.com", true);
  const denied = page.waitForResponse(
    (r) => r.url() === origin + "/v1/auth/refresh",
  );
  await page.goto(origin + "/account");
  assert.equal((await denied).status(), 401);
  await page.waitForURL(origin + "/sign-in");
  await call("/v1/me/library", 401);
  await call("/v1/me/profiles/artist", 401);
  console.log(
    "Shared browser account isolation and revoked refresh denial passed",
  );
}
