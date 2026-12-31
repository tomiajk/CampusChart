import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { seedReviewer, seedSession } from "./studio.mjs";

export async function checkMembership({ browser, origin, admin, key }) {
  const contexts = [];
  const directory = "admin/institutions",
    fan = "me/profiles/fan",
    artist = "me/profiles/artist",
    request = "me/institution-requests",
    move = "me/transfers";
  async function call(
    ctx,
    path,
    status = 200,
    data,
    method = data ? "POST" : "GET",
    reason = "CASE-1919",
  ) {
    const res = await ctx.request.fetch("/v1/" + path, {
      method,
      data,
      headers: { "X-CC-Request": "1", "X-CC-Reason": reason },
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
    if (role) await seedReviewer(admin, key, token, "campus-" + role, [role]);
    else {
      const {
        rows: [{ id }],
      } = await admin.query(
        "insert into identity.account(email) values('transfer@example.test') returning id",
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
  try {
    const staff = await session("institutions"),
      other = await session("moderator"),
      user = await session();
    const base = {
      name: "Riverbank Polytechnic",
      state: "Ondo",
      initials: "RBP",
      kind: "polytechnic",
      departments: [{ faculty: "Science", name: "Physics" }],
    };
    await call(other, directory, 403);
    await call(other, directory, 403, base);
    await call(user, directory, 403, base);
    await call(staff, directory, 403, base, "POST", "");
    await call(staff, directory, 422, { ...base, country: "US" });
    const first = (await call(staff, directory, 201, base)).id;
    await call(staff, directory, 409, base);
    const department = (await call(user, "institutions/" + first))
      .departments[0].id;
    await call(
      user,
      fan,
      200,
      { version: 0, username: "CampusArtist", institution_id: first },
      "PATCH",
    );
    await call(user, move, 404, { version: 1, institution_id: first });
    const page = await user.newPage();
    await page.goto("/account/settings");
    await page.getByText("Campus membership", { exact: true }).click();
    const suggestion = { name: "Cedar Valley College", state: "Edo" };
    await page
      .getByLabel("Institution name", { exact: true })
      .fill(suggestion.name);
    await page.getByLabel("State", { exact: true }).fill(suggestion.state);
    await submit(page, "Request institution", request, 202);
    await page.getByText(/Request received/).waitFor();
    await call(user, request, 202, suggestion);
    assert.deepEqual((await call(staff, directory)).items, [suggestion]);
    const desk = await staff.newPage();
    await desk.goto("/staff/institutions");
    await desk.getByRole("button", { name: /Cedar Valley/ }).click();
    const form = desk
      .locator("form")
      .filter({ hasText: "Register an institution" });
    for (const [name, value] of Object.entries({
      initials: "CVC",
      aliases: "Cedar Hills",
      domains: "cedar.example.test",
      faculty: "Science",
      department: "Maths",
      reference: "CASE-1919",
    }))
      await form.locator("[name=" + name + "]").fill(value);
    await form.locator("select").selectOption("college_of_education");
    await form.getByRole("checkbox").check();
    const { id: second } = await submit(
      desk,
      "Register institution",
      directory,
      201,
    );
    await desk.getByText("No outstanding suggestions.").waitFor();
    const results = await call(user, "institutions?q=Cedar%20Hills");
    assert.equal(results.items.length, 1);
    const school = results.items[0];
    assert.equal(school.id, second);
    assert.equal(school.departments[0].name, "Maths");
    assert.ok(!("domains" in school));
    console.log(
      "Staff boundaries, missing campus request, registration and alias search passed",
    );
    const join = {
      version: 1,
      institution_id: first,
      department_id: department,
      details: { primary_genre: "Soul" },
    };
    await call(user, artist, 422, {
      ...join,
      department_id: school.departments[0].id,
    });
    const profile = await call(user, artist, 201, join);
    assert.equal(profile.department_id, department);
    const transfer = { version: profile.version, institution_id: second };
    await call(user, move, 409, transfer);
    await admin.query(
      "update membership.period set starts_at=now()-interval '2160 hours' where artist_id=$1",
      [profile.artist_id],
    );
    await call(user, move, 409, { ...transfer, version: 1 });
    await call(user, move, 409, { ...transfer, institution_id: first });
    await page.reload();
    await page.getByText("Campus membership", { exact: true }).click();
    await page.getByLabel("Search campuses").fill("CVC");
    await page.getByRole("button", { name: /Cedar Valley/ }).click();
    const receipt = await submit(page, "Confirm transfer", move, 200);
    await page
      .getByText("Artist campus changed to Cedar Valley College.")
      .waitFor();
    assert.equal(receipt.version, profile.version + 1);
    await page.reload();
    await page.getByText("Campus membership", { exact: true }).click();
    await page
      .getByText("Artist campus · Cedar Valley College", { exact: true })
      .waitFor();
    await call(user, move, 409, transfer);
    await call(user, move, 409, {
      version: receipt.version,
      institution_id: first,
    });
    const after = await call(user, artist);
    assert.equal(after.institution_id, second);
    assert.equal(after.department_id, "");
    assert.equal(after.artist_id, profile.artist_id);
    assert.equal((await call(user, fan)).institution_id, first);
    const periods = await admin.query(
      "select institution_id,ends_at is null as current,starts_at=lag(ends_at) over(order by starts_at) as adjacent from membership.period where artist_id=$1 order by starts_at",
      [profile.artist_id],
    );
    assert.deepEqual(periods.rows, [
      { institution_id: first, current: false, adjacent: null },
      { institution_id: second, current: true, adjacent: true },
    ]);
    console.log(
      "Membership, department checks, transfer boundary, cooldown and fan independence passed",
    );
    const retire = desk
      .locator("form")
      .filter({ hasText: "Retire an institution" });
    await retire.getByLabel("Search campuses").fill("CVC");
    await retire.getByRole("button", { name: /Cedar Valley/ }).click();
    await retire.locator("input[name=reference]").fill("CASE-1919");
    desk.once("dialog", (dialog) => dialog.accept());
    await submit(
      desk,
      "Retire institution",
      directory + "/" + second,
      204,
      "DELETE",
    );
    await call(user, "institutions/" + second, 404);
    assert.deepEqual((await call(user, "institutions?q=CVC")).items, []);
    await call(user, move, 422, {
      version: after.version,
      institution_id: second,
    });
    await call(staff, directory + "/" + second, 404, undefined, "DELETE");
    await admin.query(
      "update identity.session set authenticator_until=null where account_id=(select id from identity.account where email='campus-institutions@example.test')",
    );
    await call(staff, directory + "/" + first, 403, undefined, "DELETE");
    await call(user, "institutions/" + first);
    const audit = await admin.query(
      "select outcome from staff.audit where reason='CASE-1919' and operation like '%/admin/institutions%' order by id",
    );
    for (const status of [403, 201, 204])
      assert.ok(audit.rows.some((row) => row.outcome === status));
    console.log("Retirement, directory removal and staff audit passed");
  } finally {
    await Promise.all(contexts.map((ctx) => ctx.close()));
  }
}
