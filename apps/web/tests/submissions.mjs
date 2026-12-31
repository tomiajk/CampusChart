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

const root = origin + "/staff/submissions";
const btn = (p, name) =>
  p.getByRole("button", { name, exact: true }).first().click();
async function decide(p, action) {
  await p.locator("[name=choice]").selectOption(action);
  if (["changes_requested", "rejected"].includes(action))
    await p.locator("textarea").fill("Correct the credit");
  if (action === "schedule")
    await p
      .locator("[name=publish_at]")
      .fill(new Date(Date.now() + 86400000).toISOString().slice(0, 16));
  await p.locator("[name=reference]").last().fill("CASE-124");
  await btn(p, "Confirm decision");
}
try {
  for (const width of [320, 390, 1280]) {
    const p = await browser.newPage({ viewport: { width, height: 850 } });
    p.setDefaultTimeout(15000);
    await p.goto(origin + "/staff");
    await p.getByRole("link", { name: "Music submissions" }).click();
    await btn(p, "Inspect submission");
    await p.getByText(/Compare these song IDs/).waitFor();
    assert.ok(await p.locator("option[value=approve]").isDisabled());
    await p.locator("[name=reference]").first().fill("CASE-123");
    await btn(p, "Start review");
    await p.getByText("Review started.").waitFor();
    await btn(p, "Inspect 512px");
    await p.getByText("Cover loaded for inspection.").waitFor();
    assert.equal(
      await p.evaluate(() => document.documentElement.scrollWidth),
      width,
    );
    if (process.env.CC_SCREEN)
      await p.screenshot({
        path: ".next/release-" + width + ".png",
        fullPage: true,
      });
    await decide(p, "approve");
    await p.getByText(/ · published$/).waitFor();
    await btn(p, "Inspect submission");
    await btn(p, "Inspect 1024px");
    await decide(p, "schedule");
    await p.getByText(/ · scheduled$/).waitFor();
    await btn(p, "Inspect submission");
    await p.getByText(/No artwork attached/).waitFor();
    await decide(p, "changes_requested");
    await p.getByText(/No pending submissions/).waitFor();
    await p.close();
    console.log("Verified music submissions", width);
  }
  process.env.CC_API_ORIGIN = origin;
  const p = await browser.newPage();
  p.setDefaultTimeout(15000);
  const jpeg = await p.screenshot({
    type: "jpeg",
    clip: { x: 0, y: 0, width: 512, height: 512 },
  });
  const id = "00000000-0000-4000-8000-000000000001",
    song = id.slice(0, -1) + "2";
  const row = {
    id,
    song,
    version: 8,
    state: "submitted",
    submitted_at: "2026-12-07T00:00:00Z",
  };
  let images = 0,
    writes = [],
    denied = false;
  await p.route("**/v1/**", (route) => {
    const r = route.request(),
      url = new URL(r.url()),
      key = url.pathname;
    const json = (json, status = 200) => route.fulfill({ json, status });
    if (key.endsWith("/terms")) return json([]);
    if (key.endsWith("/submissions")) return json([row]);
    if (key.endsWith("/artwork")) {
      images++;
      if (denied) return json({}, 403);
      return route.fulfill({ contentType: "image/jpeg", body: jpeg });
    }
    if (r.method() === "GET")
      return json({
        submission: { ...row, num: 2, declaration: "v1" },
        artist: id,
        version: 8,
        metadata: {
          title: "Private title",
          genres: [1],
          languages: [10],
          explicit: false,
          copyright_owner: "Sample owner",
          version_type: "original",
          release_date: "2026-12-06",
          artwork_id: id,
        },
        possible_duplicates: [],
      });
    writes.push([
      key,
      r.postDataJSON(),
      r.headers()["x-cc-reason"],
      r.headers()["x-cc-request"],
    ]);
    if (key.endsWith("/start"))
      return json({
        id: song,
        submission_id: id,
        version: 9,
        state: "in_review",
      });
    return json({}, 409);
  });
  await p.goto(root);
  await btn(p, "Inspect submission");
  await p.getByText("Private title").waitFor();
  assert.equal(images, 0);
  await btn(p, "Inspect 1024px");
  await p.getByText("Cover loaded for inspection.").waitFor();
  const src = await p
    .getByAltText("Cover for Private title")
    .getAttribute("src");
  await p.locator("[name=reference]").first().fill("CASE-123");
  await btn(p, "Start review");
  await p.getByText("Review started.").waitFor();
  await decide(p, "rejected");
  await p.getByText(/Submission changed/).waitFor();
  assert.deepEqual(writes, [
    ["/v1/staff/submissions/" + id + "/start", { version: 8 }, "CASE-123", "1"],
    [
      "/v1/staff/submissions/" + id + "/decisions",
      { version: 9, decision: "rejected", reason: "Correct the credit" },
      "CASE-124",
      "1",
    ],
  ]);
  assert.equal(await p.getByText("Private title").count(), 0);
  assert.equal(
    await p.evaluate(
      async (src) =>
        fetch(src).then(
          () => true,
          () => false,
        ),
      src,
    ),
    false,
  );
  denied = true;
  await btn(p, "Refresh queue");
  await btn(p, "Inspect submission");
  await btn(p, "Inspect 512px");
  await p.getByText(/Fresh music review access/).waitFor();
  assert.equal(await p.getByText("Private title").count(), 0);
  console.log(
    "Verified private artwork, version binding, stale decision and denial",
  );
} catch (e) {
  console.error(e);
  process.exitCode = 1;
} finally {
  await browser.close();
  server.close();
  await app.close();
}
