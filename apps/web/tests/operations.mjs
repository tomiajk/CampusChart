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
const root = origin + "/staff/operations";
async function action(p, label, ref = "OPS-131") {
  const block = p
    .locator("details")
    .filter({ has: p.locator("summary", { hasText: label }) })
    .first();
  await block.locator("summary").click();
  if (label === "Open incident")
    await block.locator("select").selectOption("2");
  await block.locator("[name=reference]").fill(ref);
  await block.getByRole("button").click();
}
try {
  for (const width of [320, 390, 1280]) {
    const p = await browser.newPage({ viewport: { width, height: 850 } });
    p.setDefaultTimeout(15000);
    const link = async (name) => {
      await p.getByRole("button", { name: "Workspace menu" }).click();
      await p
        .getByRole("navigation", { name: "Staff navigation" })
        .getByRole("link", { name, exact: true })
        .click();
    };
    const fits = async () =>
      assert.equal(
        await p.evaluate(() => document.documentElement.scrollWidth),
        width,
      );
    await p.goto(origin + "/staff");
    await link("Operations");
    await p.getByText("Healthy at last check").waitFor();
    const retryLabel = p.locator("summary", { hasText: "Retry delivery" });
    assert.ok((await retryLabel.boundingBox()).height < 80);
    await fits();
    if (process.env.CC_SCREEN)
      await p.screenshot({
        path: ".next/ops-" + width + ".png",
        fullPage: true,
      });
    await action(p, "Retry delivery");
    await p.getByText("No expired leases to recover.").waitFor();
    await link("Security alerts");
    await action(p, "Mark reviewed");
    await p.getByText("Security alert reviewed.").waitFor();
    await p.reload();
    await p.getByText(/Alert 21/).waitFor();
    assert.equal(await p.getByText(/Alert 28/).count(), 0);
    await link("Incidents");
    await action(p, "Open incident");
    await p.getByText("Incident opened.").waitFor();
    for (const [i, state] of ["contained", "restored", "closed"].entries()) {
      await action(p, "Mark " + state, "OPS-" + (140 + i));
      await p.getByText("Incident marked " + state + ".").waitFor();
    }
    await p.getByLabel(/Status on this page/).selectOption("closed");
    await p.getByText("Incident timeline").click();
    await p.getByText("closed · v4").waitFor();
    assert.equal(await p.locator("summary", { hasText: "Mark " }).count(), 0);
    await fits();
    if (process.env.CC_SCREEN)
      await p.screenshot({
        path: ".next/incident-" + width + ".png",
        fullPage: true,
      });
    await p.close();
    console.log(
      "Verified worker recovery, alerts and incident lifecycle at",
      width,
    );
  }
  process.env.CC_API_ORIGIN = origin;
  const p = await browser.newPage();
  p.setDefaultTimeout(15000);
  const id = "00000000-0000-4000-8000-000000000011",
    time = "2026-12-20T12:00:00Z";
  let retry,
    advance,
    review,
    cursor,
    denied = false;
  await p.route("**/v1/**", (route) => {
    const req = route.request(),
      url = new URL(req.url()),
      key = url.pathname.slice(4);
    const json = (json, status = 200) => route.fulfill({ json, status });
    if (key === "staff/operations")
      return json({
        environment: "staging",
        as_of: time,
        enabled: [],
        configuration_history: [],
        heartbeat: null,
        expired_leases: retry ? [] : [{ notice: 12, attempts: 4 }],
        queued_mail: 0,
        failed_mail: 1,
        oldest_delivery: null,
        incidents: 1,
        security_alerts: 51,
        providers: {},
      });
    if (key === "staff/operations/mail/12/retry") {
      retry = req.postDataJSON();
      return json({ id, state: "queued" }, 202);
    }
    if (key === "staff/operations/alerts") {
      if (denied) return json({}, 403);
      cursor = url.searchParams.get("before");
      return json({
        items: review
          ? []
          : Array.from({ length: cursor ? 1 : 50 }, (_, i) => ({
              id: cursor ? 1 : 51 - i,
              kind: "access_denied",
              created_at: time,
            })),
      });
    }
    if (key === "staff/operations/alerts/1/review") {
      review = req.headers()["x-cc-reason"];
      return route.fulfill({ status: 204 });
    }
    if (key === "staff/incidents")
      return json({
        items: [
          {
            id,
            owner: id,
            state: "contained",
            version: 5,
            severity: 2,
            created_at: time,
            timeline: null,
          },
        ],
      });
    if (key === "staff/incidents/" + id) {
      advance = [
        req.method(),
        req.postDataJSON(),
        req.headers()["x-cc-request"],
        req.headers()["x-cc-reason"],
      ];
      return json({}, 409);
    }
    return json({}, 404);
  });
  await p.goto(root);
  await p.getByText("No heartbeat recorded.").waitFor();
  await action(p, "Retry delivery");
  await p.getByText("Recovery queued for worker review.").waitFor();
  assert.deepEqual(retry, { attempt: 4 });
  await p.goto(root + "/alerts");
  await p.getByRole("button", { name: "Next page" }).click();
  await p.getByText(/Alert 1 ·/).waitFor();
  assert.equal(cursor, "2");
  await action(p, "Mark reviewed");
  await p.getByText("Security alert reviewed.").waitFor();
  assert.equal(review, "OPS-131");
  denied = true;
  await p.getByRole("button", { name: "Refresh" }).click();
  await p.getByText(/fresh operator access/).waitFor();
  assert.equal(await p.getByText(/access denied/i).count(), 0);
  await p.goto(root + "/incidents");
  await action(p, "Mark restored");
  await p.getByText(/This record changed/).waitFor();
  assert.deepEqual(advance, [
    "PATCH",
    { state: "restored", version: 5 },
    "1",
    "OPS-131",
  ]);
  assert.equal(await p.getByText(/Owner ·/).count(), 0);
  console.log(
    "Verified missing heartbeat, attempt binding, cursor, access denial and stale incident",
  );
} catch (e) {
  console.error(e);
  process.exitCode = 1;
} finally {
  await browser.close();
  server.close();
  await app.close();
}
