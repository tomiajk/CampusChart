import assert from "node:assert/strict";
import { fixtureServer } from "./fixture-server.mjs";
import next from "next";
import { chromium } from "playwright-core";
delete process.env.CC_API_ORIGIN;
const app = next({ dev: false });
await app.prepare();
const server = fixtureServer(app.getRequestHandler());
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const origin = "http://127.0.0.1:" + server.address().port;
const browser = await chromium.launch({ channel: "chrome" });
const id = "00000000-0000-4000-8000-000000000011";
const other = "00000000-0000-4000-8000-000000000055";
const ref = "CASE-421";
try {
  for (const width of [320, 390, 1280]) {
    const p = await browser.newPage({ viewport: { width, height: 850 } });
    p.setDefaultTimeout(12000);
    const link = async (name) => {
      if (["Administration", "Roles", "Audit logs"].includes(name)) {
        await p.getByRole("button", { name: "Workspace menu" }).click();
        return p.getByRole("navigation", { name: "Staff navigation" })
          .getByRole("link", { name, exact: true }).click();
      }
      await p.getByRole("link", { name, exact: true }).click();
    };
    const click = (name) =>
      p.getByRole("button", { name, exact: true }).click();
    const fits = async () =>
      assert.equal(
        await p.evaluate(() => document.documentElement.scrollWidth),
        width,
      );
    await p.goto(origin + "/staff");
    await link("Administration");
    await p.getByText("Platform snapshot").waitFor();
    await fits();
    if (process.env.CC_SCREEN)
      await p.screenshot({
        path: ".next/admin-" + width + ".png",
        fullPage: true,
      });
    await link("Roles");
    await p.getByText("Role catalogue").waitFor();
    await click("Grants");
    await p.getByText("Invite a new staff member").click();
    const form = p.locator("details[open] form");
    await form.getByLabel("Verified account ID").fill(other);
    await form.locator("select").selectOption("moderator");
    await form.getByLabel("Restrict to one resource").check();
    await form.getByLabel("Resource ID").fill(id);
    await form.getByLabel("Temporary access").check();
    await form.getByLabel("Minutes").fill("15");
    await form.locator("[name=reference]").fill(ref);
    await fits();
    await click("Propose grant");
    await p.getByText("Proposal submitted for independent approval.").waitFor();
    const card = p.locator("section.staffPanel").filter({ hasText: other });
    await card.getByText("Review proposal").click();
    await card.locator("[name=reference]").fill(ref);
    await card.getByRole("checkbox").check();
    await card.getByRole("button", { name: "Approve invitation" }).click();
    const invite = await card.locator("code").innerText();
    await link("Accept staff invitation ›");
    await p.getByLabel("Invitation ID").fill(invite);
    await p.locator("[name=reference]").fill(ref);
    await click("Accept invitation");
    await p.getByText(/Invitation accepted/).waitFor();
    await link("Roles");
    await click("Grants");
    await card.getByText("Revoke grant").click();
    await card.locator("details[open] [name=reference]").fill(ref);
    await card.locator("details[open]").getByRole("checkbox").check();
    await click("Confirm revocation");
    await card.getByText("Revoked", { exact: true }).waitFor();
    await link("Audit logs");
    await p.getByRole("searchbox").fill("revoke");
    await p.locator("summary").click();
    await p.getByText(/Audit reference · DEMO/).waitFor();
    await fits();
    if (process.env.CC_SCREEN)
      await p.screenshot({
        path: ".next/audit-" + width + ".png",
        fullPage: true,
      });
    await p.close();
    console.log(
      "Verified administration, temporary scope, approval, invitation, revocation and audit at",
      width,
    );
  }
  process.env.CC_API_ORIGIN = origin;
  const p = await browser.newPage();
  p.setDefaultTimeout(10000);
  const acceptance = [];
  let write,
    denied = false,
    cursor;
  const time = "2026-12-20T10:30:00Z";
  await p.route("**/v1/**", (route) => {
    const req = route.request(),
      u = new URL(req.url()),
      path = u.pathname.slice(4);
    const json = (json, status = 200) => route.fulfill({ json, status });
    if (path === "auth/challenges") {
      acceptance.push(req.postDataJSON().purpose);
      return json({ challenge_id: id });
    }
    if (path === "auth/verify") {
      acceptance.push(req.postDataJSON().factor);
      return route.fulfill({ status: 204 });
    }
    if (path === "staff/invitations/" + id + "/accept") {
      acceptance.push(req.headers()["x-cc-reason"]);
      return json({ id: other, state: "granted" }, 201);
    }
    if (path === "staff/audit") {
      if (denied) return json({}, 403);
      cursor = u.searchParams.get("before");
      return json({
        items: Array.from({ length: cursor ? 1 : 50 }, (_, i) => ({
          id: cursor ? 5 : 55 - i,
          environment: "staging",
          actor: id,
          role: "moderator",
          operation: cursor ? "Older record" : "Review",
          target: other,
          reason: ref,
          request_id: "fixture",
          outcome: 200,
          high_impact: true,
          occurred_at: time,
          sensitive: "private fixture",
        })),
      });
    }
    if (path === "staff/roles") return json({ roles: ["music", "moderator"] });
    if (path === "staff/grants" && req.method() === "GET")
      return json({
        items: [
          {
            id,
            account: other,
            role: "music",
            scope: "*",
            version: 7,
            active: true,
            review_due: time,
            last_active: time,
            expires_at: null,
            revoked_at: null,
          },
        ],
      });
    if (path === "staff/grants") {
      write = {
        body: req.postDataJSON(),
        reason: req.headers()["x-cc-reason"],
        csrf: req.headers()["x-cc-request"],
      };
      return json({}, 409);
    }
    return json({}, 404);
  });
  await p.goto(origin + "/staff/roles");
  await p.getByRole("button", { name: "Grants" }).click();
  await p.getByText("Propose another role").click();
  const form = p.locator("details[open] form");
  await form.locator("select").selectOption("moderator");
  await form.locator("[name=reference]").fill(ref);
  await form.getByRole("button", { name: "Propose grant" }).click();
  await p.getByText(/The account changed/).waitFor();
  assert.deepEqual(write, {
    body: {
      account_id: other,
      version: 7,
      role: "moderator",
      scope: "*",
      minutes: 0,
    },
    reason: ref,
    csrf: "1",
  });
  await p.getByRole("button", { name: "Workspace menu" }).click();
  await p.getByRole("link", { name: "Audit logs" }).click();
  await p.getByRole("button", { name: "Next page" }).click();
  await p.getByText(/Older record/).waitFor();
  assert.equal(cursor, "6");
  assert(!(await p.locator("body").innerText()).includes("private fixture"));
  denied = true;
  await p.getByRole("button", { name: "Refresh" }).click();
  await p.getByText(/different role/).waitFor();
  assert.equal(await p.getByText(/Older record/).count(), 0);
  await p.goto(origin + "/staff/invitations");
  await p.getByLabel("Invitation ID").fill(id);
  await p.locator("[name=reference]").fill(ref);
  await p.getByRole("button", { name: "Continue to verification" }).click();
  await p.getByRole("button", { name: "Request email code" }).click();
  await p.getByLabel("Email code").fill("000000");
  await p.getByLabel("Authenticator code").fill("123456");
  await p.getByRole("button", { name: "Verify and accept" }).click();
  await p.getByText(/Invitation accepted/).waitFor();
  assert.deepEqual(acceptance, ["reauth", "123456", ref]);
  console.log(
    "Verified principal version, stale grant, audit cursor and denied audit access",
  );
} catch (e) {
  console.error(e);
  process.exitCode = 1;
} finally {
  await browser.close();
  server.close();
  await app.close();
}
