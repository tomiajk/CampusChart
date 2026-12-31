import assert from "node:assert/strict";
import { createServer } from "node:http";
import next from "next";
import { chromium } from "playwright-core";
delete process.env.CC_API_ORIGIN;
const app = next({ dev: false });
await app.prepare();
const server = createServer(app.getRequestHandler());
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const origin = "http://127.0.0.1:" + server.address().port;
const browser = await chromium.launch({ channel: "chrome" });

const root = origin + "/staff/editorial";
const click = (p, name) => p.getByRole("button", { name, exact: true }).click();
async function create(p) {
  await p.locator("[name=reason]").fill("Campus showcase");
  await p.locator("[name=reference]").fill("PICK-12");
  await click(p, "Propose pick");
  await p.getByText(/Proposal created/).waitFor();
  await click(p, "Load preview");
}
async function approve(p, sample = false) {
  await p.getByRole("checkbox").check();
  await p.locator("[name=reference]").fill("PICK-13");
  await click(p, sample ? "Approve preview" : "Approve placement");
}
try {
  for (const [width, type] of [
    [320, "artist"],
    [390, "song"],
    [1280, "institution"],
  ]) {
    const p = await browser.newPage({ viewport: { width, height: 850 } });
    p.setDefaultTimeout(15000);
    await p.goto(origin + "/staff");
    await p.getByRole("link", { name: "Editorial", exact: true }).click();
    await p.getByLabel(/Placement type/).selectOption(type);
    await click(p, "Find targets");
    await p
      .getByRole("button", { name: /^Choose / })
      .first()
      .click();
    const card = p.locator(".discoverRow");
    const href = await card.getAttribute("href");
    assert.ok(
      href.startsWith(
        type === "institution" ? "/campuses/" : "/" + type + "s/",
      ),
    );
    assert.equal(await card.getAttribute("target"), "_blank");
    await create(p);
    await p.getByText("Awaiting approval").waitFor();
    assert.equal(await card.getAttribute("href"), href);
    assert.equal(
      await p.evaluate(() => document.documentElement.scrollWidth),
      width,
    );
    if (process.env.CC_SCREEN)
      await p.screenshot({
        path: ".next/editorial-" + width + ".png",
        fullPage: true,
      });
    await approve(p, true);
    await p.getByText("Approved window open").waitFor();
    assert.equal(await p.getByRole("checkbox").count(), 0);
    await p.close();
    console.log("Verified", type, "placement at", width);
  }
  process.env.CC_API_ORIGIN = origin;
  const p = await browser.newPage();
  p.setDefaultTimeout(15000);
  const id = (n) => "00000000-0000-4000-8000-" + String(n).padStart(12, "0");
  let code = 409,
    write,
    input;
  const iso = (days) => new Date(Date.now() + days * 86400000).toISOString();
  await p.route("**/v1/**", (route) => {
    const r = route.request(),
      url = new URL(r.url()),
      key = url.pathname;
    const json = (json, status = 200) => route.fulfill({ json, status });
    if (key.endsWith("/search"))
      return json({
        items: [{ id: id(1), kind: "artist", name: "Sample artist" }],
        next_cursor: "",
      });
    if (key.endsWith("discovery-picks")) {
      input = r.postDataJSON();
      return json({ id: id(2) }, 201);
    }
    if (key.endsWith("/approve")) {
      write = [
        key,
        r.method(),
        r.postData(),
        r.headers()["x-cc-reason"],
        r.headers()["x-cc-request"],
      ];
      return code === 204 ? route.fulfill({ status: 204 }) : json({}, code);
    }
    const pick = key.split("/").pop(),
      expired = pick === id(5);
    return json({
      id: pick,
      target: id(1),
      kind: "artist",
      name: "Sample artist",
      reason: "Confidential reason",
      starts_at: iso(expired ? -2 : 0),
      ends_at: iso(expired ? -1 : 1),
      author: id(4),
      reviewer: null,
      approved_at: null,
    });
  });
  await p.goto(root);
  await click(p, "Find targets");
  await click(p, "Choose Sample artist");
  await create(p);
  await p.getByText(/Another editor must/).waitFor();
  assert.equal(input.id, id(1));
  assert.equal(input.reason, "Campus showcase");
  assert.equal(input.reference, undefined);
  assert.equal(await p.getByRole("checkbox").count(), 0);
  await p.getByLabel("Pick ID").fill(id(5));
  await click(p, "Load preview");
  await p.getByText("Expired").waitFor();
  assert.equal(await p.getByRole("checkbox").count(), 0);
  await p.getByLabel("Pick ID").fill(id(3));
  for (code of [409, 403, 204]) {
    await click(p, "Load preview");
    await approve(p);
    await p
      .getByText(
        code === 409
          ? /Approval unavailable/
          : code === 403
            ? /Fresh editor access/
            : /Placement approved/,
      )
      .waitFor();
    assert.deepEqual(write, [
      "/v1/staff/discovery-picks/" + id(3) + "/approve",
      "POST",
      null,
      "PICK-13",
      "1",
    ]);
    assert.equal(await p.getByText("Confidential reason").count(), 0);
  }
  console.log(
    "Verified author restriction, expiry, approval binding, conflict and denial",
  );
} catch (e) {
  console.error(e);
  process.exitCode = 1;
} finally {
  await browser.close();
  server.close();
  await app.close();
}
