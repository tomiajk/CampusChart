import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { seedSession } from "./studio.mjs";

export async function checkLifecycle({
  admin,
  origin,
  key,
  browser,
  worker,
  rows,
  editions,
  inbox,
}) {
  const contexts = [];
  async function login(row) {
    const email = "chart" + row.n + "@example.test";
    const {
      rows: [{ id }],
    } = await admin.query("select id from identity.account where email=$1", [
      email,
    ]);
    const ctx = await browser.newContext({
      baseURL: origin,
      ignoreHTTPSErrors: true,
    });
    contexts.push(ctx);
    const token = randomBytes(32).toString("base64url");
    await seedSession(admin, key, token, id);
    await ctx.addCookies([
      {
        url: origin,
        name: "__Host-cc-access",
        value: token,
        httpOnly: true,
        secure: true,
        sameSite: "Lax",
      },
    ]);
    return { ...row, email, id, ctx, page: await ctx.newPage() };
  }
  async function api(user, path, status = 200, method = "GET", data) {
    const res = await user.ctx.request.fetch("/v1/" + path, {
      method,
      data,
      headers: { "X-CC-Request": "1" },
    });
    assert.equal(
      res.status(),
      status,
      method + " " + path.split("?")[0] + " returned " + res.status(),
    );
    if (status === 200) return res.json();
  }
  async function visible(user, artist, song = artist) {
    await api(user, "artists/" + user.artist, artist);
    await api(user, "songs/" + user.song, song);
  }
  async function advance(user) {
    // Match the identity integration fixture without changing the server's limits.
    await admin.query(
      "update identity.challenge set created_at=created_at-interval '61 seconds' where target=$1",
      [user.email],
    );
    inbox.delete(user.email);
  }
  async function change(user, title, path, status, method) {
    const { page, email } = user;
    await advance(user);
    const button = (name) => page.getByRole("button", { name, exact: true });
    if (title !== "Restore account") await page.goto("/account/settings");
    if (title === "Delete account") {
      await button(title).click();
      await page
        .locator("form")
        .filter({
          has: page.getByRole("heading", { name: title, exact: true }),
        })
        .getByText("Cancel", { exact: true })
        .click();
      await visible(user, 200);
    }
    await button(
      title === "Restore account"
        ? "Requested deletion? Restore account"
        : title,
    ).click();
    const form = page
      .locator("form")
      .filter({ has: page.getByRole("heading", { name: title, exact: true }) });
    if (title === "Delete account")
      await form.locator("input[name=confirmation]").fill("DELETE");
    await form.getByText("Send verification code").click();
    const input = form.locator("input[name=code]");
    await input.waitFor();
    await worker();
    assert.ok(inbox.has(email), "missing email challenge");
    if (title === "Delete account") {
      await input.fill(inbox.get(email) === "000000" ? "111111" : "000000");
      const denied = page.waitForResponse((r) =>
        r.url().endsWith("/v1/auth/verify"),
      );
      await button(title).click();
      assert.equal((await denied).status(), 401);
      await form.getByRole("alert").waitFor();
      await visible(user, 200);
    }
    await input.fill(inbox.get(email));
    const sent = page.waitForResponse(
      (r) => r.url().endsWith("/v1/" + path) && r.request().method() === method,
    );
    await button(title).click();
    assert.equal((await sent).status(), status, title);
    await page.waitForURL(
      origin + (title === "Delete account" ? "/sign-in" : "/account"),
    );
    if (title !== "Delete account")
      await page
        .getByRole("heading", { name: "chart" + user.n, exact: true })
        .waitFor();
  }
  try {
    const erased = await login(rows[2]),
      restored = await login(rows[1]),
      converted = await login(rows[0]);
    // The local adapter exposes one synthetic channel. Connect each owner
    // in turn so the worker can revoke a real, locally issued credential.
    async function connect(user) {
      const { authorization_url } = await api(
        user,
        "me/connections/youtube",
        200,
        "POST",
        {},
      );
      const state = new URL(authorization_url).searchParams.get("state");
      assert.ok(state);
      await api(
        user,
        "connections/youtube/callback?code=local-consent&state=" +
          encodeURIComponent(state),
      );
    }
    async function queued(user) {
      const result = await admin.query(
        "select 1 from integrations.revocation where artist=$1",
        [user.artist],
      );
      assert.equal(result.rowCount, 1);
    }
    await connect(erased);
    const original = [];
    for (const item of editions)
      original.push((await api(erased, "editions/" + item.id)).entries);
    await visible(erased, 200);
    await api(
      restored,
      "me/library/follow/artist/" + erased.artist,
      204,
      "PUT",
    );
    await api(erased, "me/library/save/song/" + converted.song, 204, "PUT");
    const linked = async () =>
      (
        await admin.query(
          "select 1 from engagement.relationship where actor=$1 or (kind='artist' and target=$2)",
          [erased.id, erased.artist],
        )
      ).rowCount;
    assert.equal(await linked(), 2);
    // A pending enrollment proof must not survive permanent erasure.
    await api(erased, "me/factor", 200, "POST");
    assert.equal(
      (
        await admin.query("select 1 from identity.proof where account_id=$1", [
          erased.id,
        ])
      ).rowCount,
      1,
    );
    await api(erased, "me", 202, "DELETE");
    await queued(erased);
    await visible(erased, 404);
    await api(erased, "me/restore", 401, "POST");
    const late = await login(erased);
    await admin.query(
      "update identity.deletion set due_at=now() where account_id=$1",
      [erased.id],
    );
    await api(late, "me/restore", 409, "POST");
    await worker();
    await worker();
    await api(late, "me/profiles/fan", 401);
    assert.equal(await linked(), 0);
    await visible(erased, 404);
    for (const table of [
      "identity.account",
      "identity.session",
      "identity.proof",
      "identity.deletion",
      "identity.activity",
      "profiles.owner",
      "profiles.artist",
    ]) {
      const column = table === "identity.account" ? "id" : "account_id";
      assert.equal(
        (
          await admin.query(
            "select 1 from " + table + " where " + column + "=$1",
            [erased.id],
          )
        ).rowCount,
        0,
        table,
      );
    }
    assert.equal(
      (
        await admin.query(
          "select 1 from profiles.cleanup where account_id=$1 and artist_id=$2 and media_completed_at is not null",
          [erased.id, erased.artist],
        )
      ).rowCount,
      1,
    );
    assert.equal(
      (
        await admin.query(
          "select 1 from profiles.event where actor=$1 and event='AccountErased'",
          [erased.id],
        )
      ).rowCount,
      1,
    );
    for (const [i, item] of editions.entries()) {
      const data = await api(erased, "editions/" + item.id);
      assert.deepEqual(
        data.entries,
        original[i].map((row) =>
          row.id === erased[item.kind] ? { ...row, id: null } : row,
        ),
      );
      assert.ok(!JSON.stringify(data).includes(erased[item.kind]));
    }
    console.log(
      "Expired restoration, repeat cleanup and anonymous song and artist placements passed",
    );
    await connect(converted);
    await change(
      converted,
      "Deactivate artist profile",
      "me/profiles/artist",
      204,
      "DELETE",
    );
    await queued(converted);
    await visible(converted, 404);
    await converted.page.goto("/account/settings");
    await converted.page
      .getByRole("button", { name: "Reactivate artist profile", exact: true })
      .waitFor();
    assert.equal(
      await converted.page
        .getByRole("link", { name: "Verification status" })
        .count(),
      0,
    );
    await api(converted, "me/profiles/fan");
    assert.equal((await api(converted, "me/role")).role, "fan");
    await api(converted, "me/profiles/artist/reactivate", 409, "POST");
    await admin.query(
      "update profiles.artist set inactive_since=now()-interval '31 days' where id=$1",
      [converted.artist],
    );
    await change(
      converted,
      "Reactivate artist profile",
      "me/profiles/artist/reactivate",
      204,
      "POST",
    );
    assert.equal(
      (await api(converted, "me/profiles/artist")).artist_id,
      converted.artist,
    );
    await visible(converted, 200, 404);
    assert.equal((await api(converted, "me/role")).role, "artist");
    await api(converted, "me/profiles/fan", 403);
    console.log(
      "Artist conversion, cooldown, reactivation and archived release passed",
    );
    await connect(restored);
    const second = await login(restored);
    await admin.query(
      "update identity.session set fresh_until=null where account_id=$1",
      [restored.id],
    );
    await api(restored, "me", 403, "DELETE");
    await change(restored, "Delete account", "me", 202, "DELETE");
    await queued(restored);
    await api(second, "me/profiles/fan", 401);
    await visible(restored, 404);
    await worker();
    assert.equal(
      (
        await admin.query(
          "select 1 from identity.deletion where account_id=$1 and due_at-requested_at=interval '720 hours'",
          [restored.id],
        )
      ).rowCount,
      1,
    );
    await advance(restored);
    const { page, email } = restored;
    await page.locator("input[name=contact]").fill(email);
    await page.getByText("Get email code", { exact: false }).click();
    await page.locator("input[name=code]").waitFor();
    await worker();
    await page.locator("input[name=code]").fill(inbox.get(email));
    await page.getByText("Verify and continue").click();
    await page.waitForURL(origin + "/account");
    await api(restored, "me/profiles/fan", 403);
    await api(restored, "me/restore", 403, "POST");
    await change(restored, "Restore account", "me/restore", 204, "POST");
    await worker();
    await visible(restored, 200);
    assert.equal((await api(restored, "me/role")).role, "artist");
    await api(restored, "me/profiles/fan", 403);
    await api(restored, "me/restore", 409, "POST");
    assert.equal(
      (
        await admin.query(
          "select 1 from identity.deletion where account_id=$1",
          [restored.id],
        )
      ).rowCount,
      0,
    );
    for (const user of [erased, restored, converted]) {
      assert.equal(
        (
          await admin.query(
            "select 1 from integrations.connection where artist=$1",
            [user.artist],
          )
        ).rowCount,
        0,
      );
      assert.equal(
        (
          await admin.query(
            "select 1 from integrations.revocation where artist=$1",
            [user.artist],
          )
        ).rowCount,
        0,
      );
    }
    console.log(
      "Cancellation, invalid proof and provider disconnection passed",
    );
    const { events } = await api(restored, "me/security");
    for (const action of ["deletion_requested", "account_restored"])
      assert.ok(
        events.some((e) => e.event === action),
        action,
      );
    console.log(
      "Deletion, device revocation, grace period, fresh login, restoration and history passed",
    );
  } finally {
    await Promise.all(contexts.map((ctx) => ctx.close()));
  }
}
