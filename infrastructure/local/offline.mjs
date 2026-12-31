import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { seedSession } from "./studio.mjs";

export async function checkOffline({ browser, origin, admin, key, edition }) {
  const ctx = await browser.newContext({
    ignoreHTTPSErrors: true,
    baseURL: origin,
  });
  const path = "/editions/" + edition;
  const storage = "cc.offline.charts.v1";
  try {
    const {
      rows: [{ id }],
    } = await admin.query(
      "insert into identity.account(email) values('offline@example.test') returning id",
    );
    await admin.query(
      "insert into profiles.owner(account_id,username,name_key) values($1,'PrivateReader','privatereader')",
      [id],
    );
    const token = randomBytes(32).toString("base64url");
    await seedSession(admin, key, token, id);
    await ctx.addCookies([
      {
        url: origin,
        name: "__Host-cc-access",
        value: token,
        secure: true,
        httpOnly: true,
        sameSite: "Lax",
      },
    ]);
    const page = await ctx.newPage();
    await page.goto("/account");
    await page
      .getByRole("heading", { name: "PrivateReader", exact: true })
      .waitFor();
    await page.goto(path + "?source=private-marker");
    await page.locator(".board").waitFor();
    await page.waitForFunction(() => !!navigator.serviceWorker.controller);
    await page.waitForFunction((key) => !!localStorage.getItem(key), storage);
    const saved = await page.evaluate(
      (key) => JSON.parse(localStorage.getItem(key)),
      storage,
    );
    assert.equal(saved.length, 1);
    assert.equal(saved[0].path, path);
    assert.deepEqual(Object.keys(saved[0]).sort(), [
      "path",
      "rows",
      "saved",
      "title",
    ]);
    assert.deepEqual(
      saved[0].rows.map((row) => row[2]),
      ["Orbit 8", "Orbit 7", "Orbit 6"],
    );
    for (const value of [
      token,
      id,
      "PrivateReader",
      "private-marker",
      "offline@example.test",
    ])
      assert.ok(!JSON.stringify(saved).includes(value));
    const logout = await ctx.request.post("/v1/auth/logout", {
      headers: { "X-CC-Request": "1" },
      data: {},
    });
    assert.equal(logout.status(), 204);
    assert.equal((await ctx.request.get("/v1/me/profiles/fan")).status(), 401);
    const urls = await page.evaluate(
      async () =>
        (await caches.match("/offline.html")) &&
        (
          await Promise.all(
            (await caches.keys()).map(async (name) =>
              (await (await caches.open(name)).keys()).map((req) => req.url),
            ),
          )
        ).flat(),
    );
    assert.deepEqual(urls, [origin + "/offline.html"]);
    await ctx.setOffline(true);
    const reader = await ctx.newPage();
    const response = await reader.goto(path);
    assert.ok(response.fromServiceWorker());
    await reader.getByText("Orbit 8", { exact: true }).waitFor();
    for (const route of [
      "/account",
      "/staff",
      "/sign-in",
      "/v1/me/library",
      "/v1/me/profiles/fan",
    ]) {
      const other = await ctx.newPage();
      await assert.rejects(other.goto(route), /net::ERR_INTERNET_DISCONNECTED/);
      await other.close();
    }
    await reader.getByRole("button", { name: "Clear offline charts" }).click();
    assert.equal(
      await reader.evaluate((key) => localStorage.getItem(key), storage),
      null,
    );
    await ctx.setOffline(false);
    await reader.goto(path);
    await reader.locator(".board").waitFor();
    assert.equal((await ctx.request.get("/v1/me/library")).status(), 401);
    console.log(
      "Offline public chart, private route isolation, clearing and reconnection passed",
    );
  } finally {
    await ctx.close();
  }
}
