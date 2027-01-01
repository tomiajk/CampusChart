import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { seedReviewer, seedSession } from "./studio.mjs";
export function profileFixture({ browser, origin, admin, key }, prefix) {
  const contexts = [];
  const fan = "me/profiles/fan",
    artist = "me/profiles/artist";
  async function call(
    ctx,
    path,
    status = 200,
    data,
    method = data ? "POST" : "GET",
    reason = "CASE-1921",
  ) {
    const res = await ctx.request.fetch("/v1/" + path, {
      method,
      data,
      headers: { Origin: origin, "X-CC-Request": "1", "X-CC-Reason": reason },
    });
    assert.equal(
      res.status(),
      status,
      method + " " + path + " returned " + res.status(),
    );
    if ([200, 201].includes(status)) return res.json();
  }
  async function session(role) {
    const ctx = await browser.newContext({
      baseURL: origin,
      ignoreHTTPSErrors: true,
    });
    contexts.push(ctx);
    const token = randomBytes(32).toString("base64url");
    if (role)
      await seedReviewer(
        admin,
        key,
        token,
        prefix + "-" + role + contexts.length,
        [role],
      );
    else {
      const {
        rows: [{ id }],
      } = await admin.query(
        "insert into identity.account(email) values($1) returning id",
        [prefix + "@example.test"],
      );
      await seedSession(admin, key, token, id);
    }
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
    if (role) await call(ctx, "staff/session", 204, {});
    return ctx;
  }
  async function submit(page, name, path, status, method = "POST") {
    const sent = page.waitForResponse(
      (r) => r.url().endsWith("/v1/" + path) && r.request().method() === method,
    );
    await page.getByRole("button", { name, exact: true }).click();
    const res = await sent;
    assert.equal(res.status(), status, name + " returned " + res.status());
    if (status === 201 || status === 200) return res.json();
  }

  return { contexts, fan, artist, call, session, submit };
}
