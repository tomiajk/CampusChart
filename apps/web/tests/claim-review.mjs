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

const root = origin + "/staff/links";
const click = (p, name) =>
  p.getByRole("button", { name, exact: true }).first().click();
async function decide(p, value) {
  await p.locator("[name=decision]").selectOption(value);
  await p.locator("textarea").fill("Review the recording credits");
  await p.locator("[name=reference]").fill("LINK-321");
  await click(p, "Record decision");
}
try {
  for (const width of [320, 390, 1280]) {
    const p = await browser.newPage({ viewport: { width, height: 850 } });
    p.setDefaultTimeout(15000);
    const fits = async () =>
      assert.equal(
        await p.evaluate(() => document.documentElement.scrollWidth),
        width,
      );
    await p.goto(origin + "/staff");
    await p.getByRole("link", { name: "Platform ownership" }).click();
    await p.getByLabel(/Show claims/).selectOption("competing");
    assert.equal(
      await p.getByText("Competing song claim", { exact: true }).count(),
      2,
    );
    await fits();
    await click(p, "Inspect claim");
    await p.getByText(/Uploader identifies/).waitFor();
    await fits();
    if (process.env.CC_SCREEN)
      await p.screenshot({
        path: ".next/claims-" + width + ".png",
        fullPage: true,
      });
    await p.locator("textarea").fill("Unsubmitted draft");
    await click(p, "Review this claim");
    assert.equal(await p.locator("textarea").inputValue(), "");
    await decide(p, "confirmed");
    await p.getByText(/Decision recorded/).waitFor();
    await click(p, "Inspect claim");
    await decide(p, "confirmed");
    await p.getByText(/already assigned/).waitFor();
    await click(p, "Refresh queue");
    await click(p, "Inspect claim");
    await decide(p, "evidence_required");
    await p.getByText(/Decision recorded · evidence required/).waitFor();
    await p.close();
    console.log("Verified competing claims at", width);
  }
  process.env.CC_API_ORIGIN = origin;
  const p = await browser.newPage();
  p.setDefaultTimeout(15000);
  const id = (n) => "00000000-0000-4000-8000-" + String(n).padStart(12, "0");
  const row = (n) => ({
    id: id(n),
    song: id(n + 100),
    artist: id(n + 200),
    provider: "youtube",
    recording: "example0001",
    url: "https://music.youtube.com/watch?v=example0001",
    state: "pending",
    version: 9,
    declared_at: "2026-12-14T12:00:00Z",
    reports: ["ownership"],
    evidence: "Private file " + n,
  });
  let status = 409,
    write,
    offset;
  await p.route("**/v1/staff/links**", (route) => {
    const r = route.request(),
      u = new URL(r.url());
    if (r.method() === "GET") {
      offset = u.searchParams.get("offset");
      return route.fulfill({
        json:
          offset === "0"
            ? Array.from({ length: 50 }, (_, i) => ({
                ...row(i + 1),
                song: id(101),
              }))
            : [row(51)],
      });
    }
    write = [
      u.pathname,
      r.postDataJSON(),
      r.headers()["x-cc-reason"],
      r.headers()["x-cc-request"],
    ];
    return status === 204
      ? route.fulfill({ status })
      : route.fulfill({ status, json: {} });
  });
  await p.goto(root);
  await click(p, "Inspect claim");
  await p.getByText(/No competing song/).waitFor();
  await click(p, "Load more claims");
  await p.getByText("Private file 51").waitFor();
  assert.equal(offset, "50");
  await click(p, "Review this claim");
  await decide(p, "disputed");
  await p.getByText(/already assigned/).waitFor();
  assert.deepEqual(write, [
    "/v1/staff/links/" + id(51) + "/decisions",
    {
      version: 9,
      decision: "disputed",
      reason: "Review the recording credits",
    },
    "LINK-321",
    "1",
  ]);
  assert.equal(await p.getByText(/Private file/).count(), 0);
  status = 204;
  await click(p, "Refresh queue");
  await click(p, "Inspect claim");
  await decide(p, "rejected");
  await p.getByText(/Decision recorded/).waitFor();
  status = 403;
  await click(p, "Inspect claim");
  await decide(p, "unavailable");
  await p.getByText(/independent platform review/).waitFor();
  assert.equal(await p.getByText(/Private file/).count(), 0);
  console.log(
    "Verified cross-page comparison, version, audit reference, conflict and denial",
  );
} catch (e) {
  console.error(e);
  process.exitCode = 1;
} finally {
  await browser.close();
  server.close();
  await app.close();
}
