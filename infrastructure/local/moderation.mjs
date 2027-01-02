import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { seedReviewer, seedSession } from "./studio.mjs";

export async function checkModeration({
  browser,
  origin,
  admin,
  key,
  worker,
  release: { song, owner },
}) {
  const guest = await browser.newContext({
    baseURL: origin,
    ignoreHTTPSErrors: true,
  });
  const tip = await guest.newPage();
  await tip.goto("/songs/" + song);
  await tip
    .getByRole("button", { name: "Report incorrect attribution" })
    .click();
  const form = tip.getByRole("dialog");
  await form.getByLabel(/Report as a guest/).check();
  await form.getByLabel("Issue").selectOption("privacy");
  await form
    .locator("textarea")
    .fill("Private test details for the anonymous privacy report");
  const endpoint = origin + "/v1/reports/guest";
  await tip.route(
    endpoint,
    async (route) => {
      const headers = route.request().headers();
      assert.equal(headers["x-cc-request"], "1");
      delete headers["x-cc-request"];
      await route.continue({ headers });
    },
    { times: 1 },
  );
  const denied = tip.waitForResponse(endpoint);
  const send = form.getByRole("button", { name: "Submit report" });
  await send.click();
  const response = await denied;
  assert.equal(response.status(), 403);
  const id = response.headers()["x-request-id"];
  assert.match(id, /^[a-f0-9]{32}$/);
  assert.equal((await response.json()).request_id, id);
  await form.getByRole("alert").filter({ hasText: id }).waitFor();
  const accepted = tip.waitForResponse(endpoint);
  await send.click();
  const success = await accepted;
  assert.equal(success.status(), 201);
  assert.notEqual(success.headers()["x-request-id"], id);
  await form.getByText("Guest reports have no private status page.").waitFor();
  assert.equal(await form.getByRole("link").count(), 0);
  await guest.close();
  console.log(
    "Guest report denial, request correlation and anonymous retry passed",
  );
  const reporter = randomUUID();
  await admin.query(
    "insert into identity.account(id,email) values($1,'reporter@example.test')",
    [reporter],
  );
  await admin.query(
    "insert into profiles.owner(account_id,username,name_key) values($1,'Observer','observer')",
    [reporter],
  );
  const contexts = [];
  async function session(id, role) {
    const ctx = await browser.newContext({
      baseURL: origin,
      ignoreHTTPSErrors: true,
    });
    contexts.push(ctx);
    const token = randomBytes(32).toString("base64url");
    if (role) {
      await seedReviewer(admin, key, token, id, [role]);
      // The staff entitlement trigger provisions queue membership.
    } else await seedSession(admin, key, token, id);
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
    if (role) await api(ctx, "staff/session", {}, 204);
    return ctx;
  }
  async function api(ctx, path, data, status = 200) {
    const match = path.match(/^staff\/cases\/([^/]+)/);
    const res = await ctx.request.fetch("/v1/" + path, {
      method: data ? "POST" : "GET",
      data,
      headers: {
        "X-CC-Request": "1",
        "X-CC-Reason": match ? "case-" + match[1] : "local-review",
      },
    });
    assert.equal(
      res.status(),
      status,
      path +
        " " +
        (data?.action ?? "") +
        " " +
        (await res.text()).slice(0, 100),
    );
    if (status !== 204) return res.json();
  }
  const fan = await session(reporter),
    artist = await session(owner);
  async function publicState(visible) {
    await api(fan, "songs/" + song, undefined, visible ? 200 : 404);
    const results = await api(fan, "search?type=song&q=Lantern");
    assert.equal(
      results.items.some((r) => r.id === song),
      visible,
    );
  }
  const page = await fan.newPage();
  const ownerPage = await artist.newPage();
  async function submit(tab, label, path, status) {
    const result = tab.waitForResponse(
      (r) =>
        r.url() === origin + "/v1/" + path && r.request().method() === "POST",
    );
    await tab.getByRole("button", { name: label, exact: true }).click();
    const res = await result;
    assert.equal(res.status(), status, path);
    if (status !== 204) return res.json();
  }
  const explanation =
    "Private fixture report about inaccurate release information";
  const reference = "local-review-note";
  await publicState(true);
  // The seeded song has no artwork. This is a missing resource, not a storage outage.
  await api(fan, "songs/" + song + "/artwork?size=256", undefined, 404);
  await page.goto("/songs/" + song);
  await page
    .getByRole("button", { name: "Report incorrect attribution" })
    .click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Issue").selectOption("metadata");
  await dialog.locator("textarea").fill(explanation);
  await dialog.locator('input[name="reference"]').fill(reference);
  const receipt = await submit(page, "Submit report", "reports", 201);
  await page.getByRole("link", { name: /View report status/ }).click();
  await page.getByRole("heading", { name: "Report status" }).waitFor();
  const status = "me/reports/" + receipt.id;
  await api(artist, status, undefined, 404);
  const duplicate = await api(
    fan,
    "reports",
    { kind: "song", target: song, category: "metadata", explanation },
    201,
  );
  assert.notEqual(duplicate.id, receipt.id);
  const reviewer = await session("review-one", "moderator");
  const approver = await session("review-two", "moderator");
  const independent = await session("appeal-review", "appeals");
  const queue = await api(reviewer, "staff/cases");
  const tickets = queue.items.filter(
    (t) => t.category === "metadata" && t.kind === "song",
  );
  assert.equal(tickets.length, 1);
  const ticket = tickets[0].id;
  const root = "staff/cases/" + ticket;
  const detail = await api(reviewer, root);
  assert.equal(detail.target, song);
  assert.equal(detail.reports.length, 2);
  assert.ok(detail.reports.some((r) => r.reference === reference));
  assert.ok(!JSON.stringify(queue).includes(explanation));
  console.log(
    "Browser reporting, duplicate grouping, private receipt and staff evidence passed",
  );
  const reason = "Confidential local staff review";
  const command = (ctx, version, action, code = 200) =>
    api(
      ctx,
      root +
        (/^(hold|approve|overturn)$/.test(action)
          ? "/decisions"
          : "/transitions"),
      { version, action, reason, hours: action === "hold" ? 24 : 0 },
      code,
    );
  async function decide(ctx, action) {
    const tab = await ctx.newPage();
    tab.setDefaultTimeout(45000);
    await tab.goto("/staff/moderation/" + ticket);
    await tab.getByText(explanation, { exact: true }).first().waitFor();
    await tab.getByLabel("Review action").selectOption(action);
    if (action === "hold") await tab.getByLabel("Duration").selectOption("24");
    await tab.locator('textarea[name="reason"]').fill(reason);
    await tab.locator('form input[type="checkbox"]').check();
    const pending = tab.waitForResponse(
      (r) =>
        r.url() === origin + "/v1/" + root + "/decisions" &&
        r.request().method() === "POST",
    );
    await tab.locator("form .caseSubmit").click();
    const response = await pending;
    assert.equal(response.status(), 200, action);
    await tab.getByText(/Review saved/).waitFor();
    const result = await response.json();
    await tab.close();
    return result;
  }
  // Exercise escalation once per overdue version without waiting for the SLA.
  await admin.query(
    "update moderation.ticket set due=now()-interval '1 minute' where id=$1",
    [ticket],
  );
  await worker();
  await worker();
  assert.equal(
    (
      await admin.query(
        "select ticket from moderation.escalation where ticket=$1 and version=1",
        [ticket],
      )
    ).rowCount,
    1,
  );
  await command(reviewer, 1, "triage");
  await command(reviewer, 1, "triage", 409);
  await command(reviewer, 2, "assign");
  await command(reviewer, 3, "investigate");
  assert.equal((await decide(reviewer, "hold")).state, "pending_approval");
  await publicState(true);
  await command(reviewer, 5, "approve", 403);
  await decide(approver, "approve");
  await publicState(false);
  const history = await api(artist, "me/moderation");
  for (const secret of [explanation, reference, reason, reporter])
    assert.ok(!JSON.stringify(history).includes(secret));
  const decision = history.items.find(
    (r) => r.action === "hold" && r.target === song,
  );
  assert.ok(decision?.restricted);
  console.log(
    "Escalation, stale versions, independent approval and catalogue enforcement passed",
  );
  await ownerPage.goto("/account/cases");
  await ownerPage.getByText("Appeal decision", { exact: true }).click();
  await ownerPage
    .locator("textarea")
    .fill("The submitted metadata matches the approved release.");
  const appeal = await submit(ownerPage, "Submit appeal", "appeals", 201);
  await ownerPage.getByRole("heading", { name: "Appeal status" }).waitFor();
  const appealPath = "me/appeals/" + appeal.id;
  await api(fan, appealPath, undefined, 404);
  await api(
    artist,
    "appeals",
    { decision_id: decision.id, explanation: "Duplicate appeal" },
    409,
  );
  await publicState(false);
  await command(reviewer, 7, "assign", 403);
  await command(approver, 7, "assign", 403);
  await command(independent, 7, "assign");
  await command(independent, 8, "investigate");
  await command(independent, 9, "request_info");
  await ownerPage.goto("/account/cases");
  const reply = "Private artist clarification";
  await ownerPage.locator("textarea").fill(reply);
  await submit(
    ownerPage,
    "Send private reply",
    "me/moderation/" + ticket + "/responses",
    204,
  );
  assert.ok(!JSON.stringify(await api(fan, status)).includes(reply));
  assert.ok(
    (await api(independent, root)).responses.some(
      (r) => r.explanation === reply,
    ),
  );
  await command(independent, 10, "investigate");
  await decide(independent, "overturn");
  await publicState(true);
  assert.equal((await api(artist, appealPath)).outcome, "overturn");
  await ownerPage.goto("/account/cases?appeal=" + appeal.id);
  await ownerPage.getByText("Outcome · overturn").waitFor();
  const notices = await api(artist, "me/notifications?role=account");
  assert.ok(notices.items.some((n) => n.template === "case_update"));
  for (const secret of [reason, explanation, reply, reference, reporter])
    assert.ok(!JSON.stringify(notices).includes(secret));
  // Reinstatement must not broaden access to the appeal or private response.
  await api(fan, appealPath, undefined, 404);
  assert.ok(!JSON.stringify(await api(fan, status)).includes(reply));
  await Promise.all(contexts.map((c) => c.close()));
  console.log(
    "Independent appeal, private response, outcome and reinstatement passed",
  );
}
