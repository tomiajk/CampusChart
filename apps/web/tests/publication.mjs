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

const root = origin + "/staff/charts";
const id = "00000000-0000-4000-8000-000000000011";
const button = (p, name) =>
  p.getByRole("button", { name, exact: true }).click();
async function approve(p, sample = false) {
  await p.getByLabel("Confirm approval").selectOption("approve");
  await p.locator("[name=reference]").fill("REV-123");
  await button(p, sample ? "Publish preview" : "Publish edition");
}
try {
  for (const width of [320, 390, 1280]) {
    const p = await browser.newPage({ viewport: { width, height: 850 } });
    p.setDefaultTimeout(15000);
    const nav = async (name) => {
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
    await nav("Chart management");
    await p.getByLabel("Edition type").selectOption("correction");
    await p.getByLabel("Latest revision ID").fill(id);
    await p
      .getByLabel("Public correction notice")
      .fill("Corrected campus attribution");
    await p.locator("[name=reference]").first().fill("REV-122");
    await button(p, "Prepare proposal");
    const text = await p.getByText(/^Private proposal/).innerText();
    await fits();
    await nav("Edition review");
    await p.getByLabel("Proposal ID").fill(text.slice(-36));
    await button(p, "Load proposal");
    await p.getByText("Sample correction notice").waitFor();
    await fits();
    if (process.env.CC_SCREEN)
      await p.screenshot({
        path: ".next/review-" + width + ".png",
        fullPage: true,
      });
    await approve(p, true);
    await p.getByText("Preview published").waitFor();
    await p.getByText(/Revision 2/).waitFor();
    await p.close();
    console.log("Verified correction and review", width);
  }
  process.env.CC_API_ORIGIN = origin;
  const p = await browser.newPage();
  p.setDefaultTimeout(15000);
  let status = 409,
    write;
  const row = {
    id,
    preparer: id,
    series: id,
    version: "v1",
    kind: "song",
    cadence: "weekly",
    starts_at: "2026-12-06T23:00:00Z",
    ends_at: "2026-12-13T23:00:00Z",
    created_at: "2026-12-14T00:00:00Z",
    previous: null,
    reason: "",
    institution: null,
    checksum: "b".repeat(64),
    candidates: [{ id, units: 300, institutions: [id] }],
  };
  await p.route("**/v1/**", (route) => {
    const r = route.request();
    if (r.method() === "GET") return route.fulfill({ json: row });
    write = [
      r.url(),
      r.postDataJSON(),
      r.headers()["x-cc-reason"],
      r.headers()["x-cc-request"],
    ];
    if (r.url().endsWith("/chart-activations"))
      return route.fulfill({
        status: 201,
        json: { effective_from: row.created_at },
      });
    if (r.url().endsWith("/editions")) return route.fulfill({ json: row });
    return route.fulfill({ status, json: { revision: id, id, number: 1 } });
  });
  await p.goto(root);
  await p.getByText("Activate chart rules").click();
  await p.getByLabel("Simulation ID").fill(id);
  await p.locator("[name=reference]").last().fill("RULE-123");
  await button(p, "Activate rules");
  await p.getByText(/Rules effective/).waitFor();
  assert.deepEqual(write.slice(1), [{ simulation: id }, "RULE-123", "1"]);
  await p.locator("[name=kind]").selectOption("song");
  await p.locator("[name=start]").fill("2026-12-07");
  await p.locator("[name=reference]").first().fill("DRAFT-123");
  await button(p, "Prepare proposal");
  await p.getByText(/^Private proposal/).waitFor();
  assert.deepEqual(write.slice(1), [
    { kind: "song", cadence: "weekly", start: "2026-12-07" },
    "DRAFT-123",
    "1",
  ]);
  console.log("Verified activation and private preparation");
  await p.goto(root + "/review");
  await p.getByLabel("Proposal ID").fill(id);
  for (status of [409, 403, 201, 200]) {
    await button(p, "Load proposal");
    await approve(p);
    await p
      .getByText(
        status === 409
          ? /Publication held/
          : status === 403
            ? /fresh publisher/
            : /Edition published/,
      )
      .waitFor();
    assert.deepEqual(write, [
      origin + "/v1/staff/editions/" + id + "/publish",
      { checksum: row.checksum },
      "REV-123",
      "1",
    ]);
    assert.equal(await p.getByText(/^Private proposal/).count(), 0);
    if (status < 300)
      assert.equal(
        await p.getByText(/View official edition/).getAttribute("href"),
        "/editions/" + id,
      );
  }
  console.log("Verified checksum, conflict, denial and idempotent receipts");
} finally {
  await browser.close();
  server.close();
  await app.close();
}
