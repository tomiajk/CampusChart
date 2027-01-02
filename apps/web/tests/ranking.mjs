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

const root = origin + "/staff/ranking",
  id = "00000000-0000-4000-8000-000000000011";
const click = (p, name) => p.getByRole("button", { name, exact: true }).click();
async function save(p) {
  await p.locator("[name=state]").selectOption("flagged");
  await p.getByLabel("Private evidence").fill("Test evidence");
  await p.locator("[name=reference]").fill("CASE-234");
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
    await p.goto(origin + "/staff/charts");
    await p.getByText(/Run simulations and inspect/).click();
    await p.getByText("New simulation").waitFor();
    await p.locator("[name=reference]").fill("RUN-456");
    await click(p, "Queue simulation");
    await p.getByText(/Run ID entered/).waitFor();
    await click(p, "Load results");
    await p.locator("summary").first().click();
    await fits();
    if (process.env.CC_SCREEN)
      await p.screenshot({
        path: ".next/ranking-" + width + ".png",
        fullPage: true,
      });
    await p.locator("[name=selection]").selectOption("excluded");
    await click(p, "Load results");
    await p.getByText(/Unranked/).waitFor();
    await p.getByRole("button", { name: "Workspace menu" }).click();
    await p
      .getByRole("navigation", { name: "Staff navigation" })
      .getByText("Ranking integrity")
      .click();
    await click(p, "Load history");
    await save(p);
    await p.getByText(/Decision 1 recorded/).waitFor();
    await click(p, "Load history");
    await p.getByText("Fictional evidence").waitFor();
    await fits();
    await p.close();
    console.log("Verified private results and integrity at", width);
  }
  process.env.CC_API_ORIGIN = origin;
  const p = await browser.newPage();
  p.setDefaultTimeout(15000);
  let keys = [],
    write,
    denied = false;
  await p.route("**/v1/**", (route) => {
    const r = route.request(),
      url = new URL(r.url());
    const json = (json, status = 200) => route.fulfill({ json, status });
    if (denied) return json({}, 403);
    if (url.pathname.endsWith("ranking-runs")) {
      keys.push(r.postDataJSON().request_id);
      return keys.length === 1
        ? json({}, 503)
        : json({ id, state: "queued" }, 202);
    }
    if (url.pathname.endsWith(id)) {
      const offset = Number(url.searchParams.get("offset"));
      return json({
        id,
        simulation: true,
        state: "completed",
        version: "ng-v1",
        units_per_point: 60,
        input_hash: "a".repeat(64),
        watermark: 1,
        period: {
          cadence: "weekly",
          start: "2026-12-06T23:00:00Z",
          end: "2026-12-13T23:00:00Z",
          cutoff: "2026-12-13T23:00:00Z",
        },
        kind: "artist",
        institution: "",
        informational: false,
        total: 51,
        checksum: "b".repeat(64),
        exclusions: {},
        items: Array.from({ length: offset ? 1 : 50 }, (_, i) => ({
          id: id.slice(0, -3) + String(i + 100).padStart(3, "0"),
          institutions: null,
          candidate_position: i + offset + 1,
          points: 1,
          units: 60,
          direct_units: 60,
          music_units: 0,
          supporters: 5,
          song_supporters: 0,
          follows: 0,
          likes: 5,
          saves: 0,
          tie: "key",
        })),
      });
    }
    if (r.method() === "GET")
      return json([
        {
          kind: "event",
          subject: "123",
          state: "pending",
          reviewer: id,
          id: 7,
          evidence: "Private review",
          recorded_at: "2026-12-14T00:00:00Z",
        },
      ]);
    write = [r.postDataJSON(), r.headers()["x-cc-reason"]];
    return json({}, 409);
  });
  await p.goto(root);
  await p.locator("[name=start]").fill("2026-12-07");
  await p.locator("[name=reference]").fill("RUN-123");
  await click(p, "Queue simulation");
  await p.getByText(/CampusCharts is unavailable/).waitFor();
  await click(p, "Queue simulation");
  await p.getByText(/Run ID entered/).waitFor();
  assert.ok(keys[0] && keys[0] === keys[1]);
  await click(p, "Load results");
  await click(p, "Next page");
  await p.getByText(/#51 /).waitFor();
  await p.goto(root + "/integrity");
  await p.locator("[name=subject]").fill("123");
  await click(p, "Load history");
  await save(p);
  await p.getByText(/Decision changed/).waitFor();
  assert.deepEqual(write, [
    {
      kind: "event",
      subject: "123",
      state: "flagged",
      previous: 7,
      evidence: "Test evidence",
    },
    "CASE-234",
  ]);
  await click(p, "Load history");
  await p.getByText("Private review").waitFor();
  denied = true;
  await click(p, "Load history");
  await p.getByText(/Independent integrity access/).waitFor();
  assert.equal(await p.getByText("Private review").count(), 0);
  console.log("Verified retry ID, pagination, stale review and denial");
} catch (error) {
  console.error(error);
  process.exitCode = 1;
} finally {
  await browser.close();
  server.close();
  await app.close();
}
