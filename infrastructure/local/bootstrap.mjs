import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { code } from "./authenticator.mjs";
import { seedSession } from "./studio.mjs";

export async function checkBootstrap({
  admin,
  browser,
  origin,
  worker,
  inbox,
  key,
  bootstrap,
}) {
  const contexts = [];
  async function client() {
    const ctx = await browser.newContext({
      baseURL: origin,
      ignoreHTTPSErrors: true,
    });
    contexts.push(ctx);
    return ctx;
  }
  async function call(ctx, path, status, data, method = data ? "POST" : "GET") {
    const r = await ctx.request.fetch("/v1/" + path, {
      method,
      data,
      headers: { "X-CC-Request": "1", "X-CC-Reason": "CASE-1917" },
    });
    assert.equal(
      r.status(),
      status,
      method + " " + path + " returned " + r.status(),
    );
    if (status === 200 || status === 202) return r.json();
  }
  async function identity(name) {
    const email = name.toLowerCase() + "@example.test";
    const {
      rows: [{ id }],
    } = await admin.query(
      "insert into identity.account(email) values($1) returning id",
      [email],
    );
    await admin.query(
      "insert into profiles.owner(account_id,username,name_key) values($1,$2,lower($2))",
      [id, name],
    );
    const ctx = await client();
    const token = randomBytes(32).toString("base64url");
    await seedSession(admin, key, token, id);
    await admin.query(
      "update identity.session set authenticator_until=null where account_id=$1",
      [id],
    );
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
    const setup = await call(ctx, "me/factor", 200, {});
    const secret = new URL(setup.uri).searchParams.get("secret");
    const step = Math.floor(Date.now() / 30000);
    const { backup_codes } = await call(ctx, "me/factor/confirm", 200, {
      proof: setup.proof,
      code: code(secret, step),
    });
    return { id, ctx, email, secret, step, backup: backup_codes[0] };
  }
  async function challenge(user, ctx = user.ctx, purpose = "reauth") {
    inbox.delete(user.email);
    const recover = purpose === "recover_email";
    const { challenge_id } = await call(
      ctx,
      recover ? "auth/recovery" : "auth/challenges",
      202,
      recover ? { purpose, target: user.email } : { purpose },
    );
    await worker();
    const email = inbox.get(user.email);
    assert.ok(email, "missing local email");
    return { purpose, challenge_id, code: email };
  }
  async function authenticate(user) {
    const proof = await challenge(user);
    const step = Math.floor(Date.now() / 30000);
    assert.ok(step > user.step);
    await call(user.ctx, "auth/verify", 204, {
      ...proof,
      factor: code(user.secret, step),
    });
    user.step = step;
  }
  async function recover(fan) {
    const ctx = await client();
    const review = await call(ctx, "auth/recovery", 202, {
      purpose: "manual",
      target: fan.email,
    });
    assert.ok(review.review_id);
    await call(ctx, "me/security", 401);
    const page = await ctx.newPage();
    await page.goto("/sign-in");
    const click = (name) =>
      page.getByRole("button", { name, exact: true }).click();
    await click("Recover account");
    await page.locator('input[name="target"]').fill(fan.email);
    await click("Send recovery code");
    await page.locator('input[name="code"]').waitFor();
    await worker();
    assert.ok(inbox.has(fan.email));
    await page.locator('input[name="code"]').fill(inbox.get(fan.email));
    await page.locator('input[name="factor"]').fill(fan.backup);
    const verified = page.waitForResponse((r) =>
      r.url().endsWith("/v1/auth/verify"),
    );
    await click("Recover and sign in");
    assert.equal((await verified).status(), 200);
    await page
      .getByRole("heading", { name: "RecoveryFan", exact: true })
      .waitFor();
    await call(fan.ctx, "me/security", 401);
    const { events } = await call(ctx, "me/security", 200);
    for (const name of ["factor_enabled", "backup_used", "recovered"])
      assert.ok(
        events.some((e) => e.event === name),
        name,
      );
    assert.ok(!JSON.stringify(events).includes(fan.backup));
    console.log(
      "Manual review isolation, browser recovery, session revocation and security events passed",
    );
    return ctx;
  }
  try {
    const owner = await identity("FirstOwner"),
      access = await identity("FirstAdmin"),
      fan = await identity("RecoveryFan");
    assert.equal(await bootstrap(owner.id, access.id), 1);
    const recovered = await recover(fan);
    await delay(
      (Math.max(owner.step, access.step) + 1) * 30000 - Date.now() + 200,
    );
    await call(await client(), "me/staff-preparation", 401);
    const page = await owner.ctx.newPage();
    await page.goto("/staff/prepare");
    await page.getByText(owner.id, { exact: true }).waitFor();
    inbox.delete(owner.email);
    await page.getByRole("button", { name: "Request email code" }).click();
    const field = page.getByLabel("Email code");
    await field.waitFor();
    await worker();
    await field.fill(inbox.get(owner.email));
    owner.step = Math.floor(Date.now() / 30000);
    await page
      .getByLabel("Authenticator code")
      .fill(code(owner.secret, owner.step));
    await page.getByRole("button", { name: "Confirm identity" }).click();
    await page.getByText(/Authenticator proof active/).waitFor();
    await page.close();
    assert.equal(await bootstrap(owner.id, access.id), 1);
    await authenticate(access);
    assert.equal(await bootstrap(owner.id, owner.id), 1);
    assert.equal(await bootstrap(owner.id, access.id, "wrong"), 1);
    assert.equal(
      (await admin.query("select * from staff.deployment")).rowCount,
      0,
    );
    // Render creates the singleton for heartbeat reporting before provisioning.
    await admin.query(
      "insert into staff.deployment(environment) values ('production')",
    );
    assert.equal(await bootstrap(owner.id, access.id), 1);
    await admin.query("update staff.deployment set environment='staging'");
    const attempts = await Promise.all([
      bootstrap(owner.id, access.id),
      bootstrap(owner.id, access.id),
    ]);
    assert.deepEqual(attempts.sort(), [0, 1]);
    assert.equal(await bootstrap(owner.id, access.id), 1);
    const { rows } = await admin.query(
      "select account,role,id from staff.entitlement order by role",
    );
    assert.deepEqual(
      rows.map((r) => [r.account, r.role]),
      [
        [access.id, "access_admin"],
        [owner.id, "owner"],
      ],
    );
    assert.equal(
      (
        await admin.query(
          "select * from staff.audit where operation='bootstrap'",
        )
      ).rowCount,
      2,
    );
    for (const user of [owner, access]) {
      assert.equal(
        (await call(user.ctx, "me/staff-preparation", 200)).proof_seconds,
        0,
      );
      await call(user.ctx, "staff/session", 403, {});
    }
    console.log(
      "Atomic bootstrap, distinct principals, confirmation, repeat denial and proof reset passed",
    );
    await delay(61000);
    const replay = await challenge(fan, recovered);
    await call(recovered, "auth/verify", 401, {
      ...replay,
      factor: fan.backup,
    });
    await authenticate(access);
    await call(access.ctx, "staff/session", 204, {});
    await call(
      access.ctx,
      "staff/grants/" + rows[1].id,
      409,
      undefined,
      "DELETE",
    );
    const guest = await client();
    const staffProof = await challenge(owner, guest, "recover_email");
    await call(guest, "auth/verify", 403, {
      ...staffProof,
      factor: owner.backup,
    });
    await call(guest, "me/security", 401);
    console.log(
      "Backup replay denial, final owner protection and staff recovery isolation passed",
    );
  } finally {
    await Promise.all(contexts.map((ctx) => ctx.close()));
  }
}
