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
async function act(p, action, confirm = false) {
  await p.getByLabel("Review action").selectOption(action);
  await p.getByLabel("Private reason").fill("Fixture reason");
  if (confirm) await p.getByRole("checkbox").check();
  await p.getByRole("button", { name: /Save review|Submit proposal/ }).click();
}
try {
  for (const width of [320, 390, 1280]) {
    const p = await browser.newPage({
      viewport: { width, height: 850 },
      hasTouch: width < 500,
    });
    p.setDefaultTimeout(9500);
    const link = async (name) => {
      if (name.test("Cases") || name.test("Appeals")) {
        const dialog = p.getByRole("dialog", { name: "Staff workspace" });
        if (!(await dialog.isVisible())) await p.getByRole("button", { name: "Workspace menu" }).click();
        return dialog.getByRole("link", { name }).click();
      }
      await p.getByRole("link", { name }).click();
    };
    const fits = async () =>
      assert.equal(
        await p.evaluate(() => document.documentElement.scrollWidth),
        width,
      );
    await p.goto(origin);
    await p.evaluate(() =>
      localStorage.setItem(
        "cc.preview.account",
        JSON.stringify({
          role: "fan",
          name: "Ada",
          campus: "OAU",
          genre: "",
          bio: "",
          google: false,
          email: "ada@example.com",
          active: true,
        }),
      ),
    );
    await p.goto(origin + "/account/settings");
    await link(/Staff preview/);
    await p.getByText("Priority queue").waitFor();
    const staff = p.getByRole("navigation", { name: "Staff navigation" });
    await p.getByText("Skip staff navigation").press("Enter");
    assert.equal(
      await p.evaluate(() => document.activeElement.id),
      "staff-content",
    );
    await p.getByRole("button", { name: "Workspace menu" }).press("Enter");
    await p.keyboard.press("Tab");
    await staff.getByText("Administration", { exact: true }).waitFor();
    assert.equal(await staff.getByRole("link").count(), 21);
    if (process.env.CC_SCREEN)
      await p.screenshot({ path: ".next/menu-" + width + ".png" });
    await staff.getByText("Administration", { exact: true }).evaluate((link) => {
      const rect = link.getBoundingClientRect();
      if (
        !link.matches(":focus-visible") ||
        rect.left < 0 ||
        rect.right > innerWidth
      )
        throw Error("Staff navigation did not reveal keyboard focus");
    });
    await fits();
    if (process.env.CC_SCREEN)
      await p.screenshot({
        path: ".next/staff-" + width + ".png",
        fullPage: true,
      });
    if (width < 500) await staff.getByText("Cases", { exact: true }).tap();
    else await link(/^Cases$/);
    await p.getByLabel("Overdue only").check();
    assert.equal(await p.locator(".staffRow").count(), 1);
    await link(/privacy/i);
    await act(p, "triage");
    await act(p, "assign");
    await act(p, "investigate");
    await act(p, "request_info");
    await p.getByText("Review saved · awaiting").waitFor();
    await fits();
    await link(/^Appeals$/);
    await link(/credits/i);
    await act(p, "assign");
    await act(p, "investigate");
    await p.getByText("Review saved · investigating").waitFor();
    await p.getByText("Appeal statement").waitFor();
    if (process.env.CC_SCREEN)
      await p.screenshot({
        path: ".next/appeal-" + width + ".png",
        fullPage: true,
      });
    await fits();
    await act(p, "overturn", true);
    await p.getByText("Review saved · closed").waitFor();
    await link(/^Appeals$/);
    await p.getByText("No cases in this view.").waitFor();
    await link(/^Cases$/);
    await link(/explicit/i);
    await act(p, "approve", true);
    await p.getByText("Review saved · resolved").waitFor();
    assert(
      !(await p.evaluate(() => JSON.stringify(sessionStorage))).includes(
        "Fixture reason",
      ),
    );
    await p.close();
    console.log(
      "Verified staff navigation, triage, reply request, approval and appeal at",
      width,
    );
  }
  process.env.CC_API_ORIGIN = origin;
  const p = await browser.newPage();
  p.setDefaultTimeout(9000);
  const path = "/v1/staff/cases";
  let allowed = false,
    details = 0,
    stale = true,
    body,
    audit,
    mutation,
    closed = false;
  const row = {
    id,
    kind: "link",
    category: "rights",
    queue: "rights",
    priority: 2,
    state: "investigating",
    version: 7,
    due: "2099-01-01T00:00:00Z",
    overdue: false,
    escalated: false,
  };
  await p.route("**/v1/**", (route) => {
    const req = route.request(),
      key = new URL(req.url()).pathname;
    const reply = (json, status = 200) => route.fulfill({ json, status });
    if (key === "/v1/auth/challenges") return reply({ challenge_id: id });
    if (key === "/v1/auth/verify") return route.fulfill({ status: 204 });
    if (key === "/v1/staff/session") {
      allowed = req.method() === "POST";
      closed = !allowed;
      return route.fulfill({ status: 204 });
    }
    if (!allowed) return reply({}, 403);
    if (key === path) return reply({ items: [row] });
    if (key === path + "/" + id) {
      details++;
      return reply({
        ...row,
        target: id,
        revision: "2",
        assigned_to_me: true,
        reports: [
          {
            explanation: "Private fixture",
            reference: "Evidence ref",
            contact: null,
            rights: null,
          },
        ],
        responses: null,
        history: null,
        decisions: null,
      });
    }
    if (key === path + "/" + id + "/decisions") {
      body = req.postDataJSON();
      audit = req.headers()["x-cc-reason"];
      mutation = req.headers()["x-cc-request"];
      if (stale) {
        stale = false;
        row.version++;
        return reply({}, 409);
      }
      return reply({ id, version: 9, state: "pending_approval" });
    }
    return reply({}, 404);
  });
  await p.goto(origin + "/staff");
  await p.getByRole("button", { name: "Request email code" }).click();
  await p.getByLabel("Email code").fill("000000");
  await p.getByLabel("Authenticator code").fill("123456");
  await p.getByRole("button", { name: "Open staff session" }).click();
  await p.locator(".staffRow").waitFor();
  assert.equal(details, 0);
  await p.locator(".staffRow").click();
  await p.getByText("Private fixture").waitFor();
  await act(p, "hold", true);
  await p.getByText(/This case changed/).waitFor();
  assert.equal(await p.getByText("Private fixture").count(), 0);
  await p.getByRole("button", { name: "Refresh" }).click();
  await act(p, "hold", true);
  await p.getByText("Review saved · pending approval").waitFor();
  assert.equal(details, 2);
  assert.deepEqual(body, {
    action: "hold",
    hours: 24,
    reason: "Fixture reason",
    version: 8,
  });
  assert.equal(audit, "case-" + id);
  assert.equal(mutation, "1");
  await p.getByRole("button", { name: "End staff session" }).click();
  await p.waitForURL(origin + "/account");
  assert(closed);
  await p.goto(origin + "/staff/moderation/" + id);
  await p.getByText(/Staff access or fresh verification/).waitFor();
  assert.equal(await p.getByText("Private fixture").count(), 0);
  assert.equal(await p.getByLabel("Review action").count(), 0);
  assert.equal(details, 2);
  console.log(
    "Verified staff session, explicit detail access, stale review and approval handoff",
  );
} catch (e) {
  console.error(e);
  process.exitCode = 1;
} finally {
  await browser.close();
  server.close();
  await app.close();
}
