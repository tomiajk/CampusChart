import { enroll } from "./authenticator.mjs";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { seedReviewer, seedSession } from "./studio.mjs";

export async function checkStaff({
  browser,
  origin,
  admin,
  key,
  worker,
  inbox,
}) {
  const sessions = [];
  async function context(role, id) {
    const ctx = await browser.newContext({
      baseURL: origin,
      ignoreHTTPSErrors: true,
    });
    sessions.push(ctx);
    const token = randomBytes(32).toString("base64url");
    if (role) await seedReviewer(admin, key, token, "local-" + role, [role]);
    else await seedSession(admin, key, token, id);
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
    if (role) await call(ctx, "session", 204, "POST");
    return ctx;
  }
  async function call(ctx, path, status = 200, method = "GET", data) {
    const response = await ctx.request.fetch("/v1/staff/" + path, {
      method,
      data,
      headers: { "X-CC-Request": "1", "X-CC-Reason": "CASE-1913" },
    });
    assert.equal(
      response.status(),
      status,
      method + " " + path + " returned " + response.status(),
    );
    if (status === 200 || status === 201) return response.json();
  }
  async function view(ctx, path, name) {
    const page = ctx.pages()[0] ?? (await ctx.newPage());
    await page.goto("/staff/" + path);
    await page.getByRole("heading", { name, exact: true }).waitFor();
  }
  try {
    await worker();
    const owner = await context("owner"),
      approver = await context("access_admin"),
      auditor = await context("auditor");
    const { capabilities } = await (
      await owner.request.get("/v1/capabilities")
    ).json();
    assert.ok(!capabilities.some((flag) => flag.startsWith("staff.")));
    const {
      rows: [{ id }],
    } = await admin.query(
      "INSERT INTO identity.account(email) VALUES('candidate@example.test') RETURNING id",
    );
    await admin.query(
      "INSERT INTO profiles.owner(account_id,username,name_key) VALUES($1,'OperatorTest','operatortest')",
      [id],
    );
    const candidate = await context(null, id);
    await admin.query(
      "UPDATE identity.session SET fresh_until=null,authenticator_until=null WHERE account_id=$1",
      [id],
    );
    const factor = await enroll(candidate, worker, inbox);
    await call(candidate, "roles", 403);
    await call(owner, "audit", 403);
    assert.ok((await call(owner, "roles")).roles.includes("operator"));
    await view(owner, "admin", "Platform snapshot");
    await view(owner, "roles", "Role catalogue");
    const before = await call(owner, "dashboard");
    const proposal = await call(owner, "grants", 201, "POST", {
      account_id: id,
      role: "operator",
      scope: "*",
      version: 0,
      minutes: 30,
    });
    assert.equal(
      (await call(owner, "dashboard")).pending_approvals,
      before.pending_approvals + 1,
    );
    const action = "approvals/" + proposal.id;
    await call(owner, action, 403, "POST");
    await call(approver, action, 200, "POST");
    const invite = "invitations/" + proposal.id + "/accept";
    await call(candidate, invite, 403, "POST");
    const grant = await factor.accept(proposal.id);
    console.log(
      "Staff dashboard, roles, independent approval and invitation passed",
    );
    const operator = candidate;
    await call(operator, "session", 403, "POST");
    await factor.login();
    await call(operator, invite, 409, "POST");
    const stats = await call(operator, "operations");
    assert.equal(stats.environment, "staging");
    assert.equal(stats.heartbeat.healthy, true);
    const alerts = "operations/alerts";
    const { rows: [alert] } = await admin.query(
      "insert into staff.alert(account, kind) values(gen_random_uuid(),'recovery_drill') returning id",
    );
    const pending = async () => (await call(operator, alerts)).items.some(
      (item) => String(item.id) === alert.id,
    );
    assert.ok(await pending());
    const review = alerts + "/" + alert.id + "/review";
    await call(operator, review, 204, "POST");
    await call(operator, review, 409, "POST");
    assert.equal(await pending(), false);
    await call(operator, "audit", 403);
    await view(operator, "operations", "Service snapshot");
    await call(approver, "grants/" + grant.id, 204, "DELETE");
    await call(operator, "operations", 403);
    const events = await call(auditor, "audit");
    assert.ok(events.items.some((row) => row.reason === "CASE-1913"));
    assert.ok(!JSON.stringify(events).includes("candidate@example.test"));
    await view(auditor, "audit", "Staff events");
    await call(owner, "session", 204, "DELETE");
    await call(owner, "dashboard", 403);
    console.log(
      "Worker health, immediate revocation, audit and staff logout passed",
    );
  } finally {
    await Promise.all(sessions.map((ctx) => ctx.close()));
  }
}
