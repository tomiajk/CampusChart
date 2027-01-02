import assert from "node:assert/strict";
import { fixtureServer } from "./fixture-server.mjs";
import { readFile } from "node:fs/promises";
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
try {
  for (const width of [320, 390, 1280]) {
    const p = await browser.newPage({ viewport: { width, height: 840 } });
    p.setDefaultTimeout(15000);
    const button = (name) =>
      p.getByRole("button", { name, exact: typeof name === "string" });
    const link = (name) => p.getByRole("link", { name });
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
          name: "Ada",
          genre: "Soul",
          role: "fan",
          campus: "OAU",
          bio: "",
          active: true,
          email: "ada@example.com",
          google: false,
        }),
      ),
    );
    await p.goto(origin + "/account/analytics");
    await p.waitForURL(origin + "/account");
    await button("Artist").click();
    await link(/Artist analytics/).click();
    await button(/Net followers/).waitFor();
    assert.match(await button(/Song views/).innerText(), /14,957/);
    const styles = await p
      .locator(".insightTiles button")
      .evaluateAll((items) =>
        items.map((item) => {
          const s = getComputedStyle(item);
          return [s.color, s.backgroundColor];
        }),
      );
    assert(styles.every(([text, fill]) => text !== fill));
    assert.notDeepEqual(styles[0], styles[1]);
    assert((await p.getByText("Compare days").boundingBox()).height < 60);
    if (process.env.CC_SCREEN)
      await p.screenshot({
        path: ".next/analytics-" + width + ".png",
        fullPage: true,
      });
    await fits();
    await button("7 days").click();
    await button(/Song views.*3,985/).click();
    await p.getByText("Compare days").click();
    assert.equal(await p.locator("tbody tr").count(), 7);
    await button("12 weeks").click();
    await p.getByText("Weekly", { exact: true }).waitFor();
    assert.equal(
      await button(/Song views/).getAttribute("aria-pressed"),
      "true",
    );
    await link(/After Hours/).click();
    await p.getByRole("heading", { name: "After Hours" }).waitFor();
    assert.equal(await button(/Net followers/).count(), 0);
    assert.equal(await button("12 weeks").getAttribute("aria-pressed"), "true");
    await p.getByText("Compare weeks").click();
    assert.equal(await p.locator("tbody tr").count(), 12);
    await fits();
    const [file] = await Promise.all([
      p.waitForEvent("download"),
      button("Export CSV").click(),
    ]);
    const csv = await readFile(await file.path(), "utf8");
    assert.match(csv, /"After Hours"/);
    assert.match(csv, /"11260","Unavailable"/);
    assert(!csv.includes("Net followers"));
    await link(/All songs/).click();
    await button(/Net followers/).waitFor();
    assert.equal(await button("12 weeks").getAttribute("aria-pressed"), "true");
    await p.goto(origin + "/account/studio");
    await link(/After Hours/).click();
    await link(/View song analytics/).click();
    await p.getByRole("heading", { name: "After Hours" }).waitFor();
    await link(/Song details/).click();
    await p.getByText("Release details").waitFor();
    await p.goto(origin + "/account/studio");
    await link(/Artist analytics/).click();
    await button(/Net followers/).waitFor();
    await p.evaluate((id) => {
      const key = "cc.preview.account";
      const a = JSON.parse(localStorage.getItem(key));
      a.studio = [
        {
          id,
          head: 1,
          version: 1,
          archived: false,
          published: null,
          submissions: [],
          links: [],
          metadata: { title: "No sample" },
        },
      ];
      localStorage.setItem(key, JSON.stringify(a));
    }, id);
    await p.goto(origin + "/account/analytics/" + id);
    await p.getByText("Analytics unavailable").waitFor();
    assert(await button("Export CSV").isDisabled());
    console.log("Verified sample analytics at", width);
    await p.close();
  }
  process.env.CC_API_ORIGIN = origin;
  const p = await browser.newPage();
  p.setDefaultTimeout(15000);
  let denied = false;
  await p.route("**/v1/**", async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const path = url.pathname.slice(4);
    const respond = (json) => route.fulfill({ json });
    if (path === "me/role") return respond({ role: "artist" });
    if (path.startsWith("me/profiles/"))
      return respond({
        role: path.endsWith("artist") ? "artist" : "fan",
        version: 1,
        username: "Ada",
        artist_id: id,
        suspended: false,
        institution_id: id,
      });
    if (path === "me/songs/" + id)
      return respond({ id, metadata: { title: "Fixture single" } });
    if (path === "me/analytics" || path === "me/songs/" + id + "/analytics") {
      if (denied) return route.fulfill({ status: 403, json: {} });
      const song = path !== "me/analytics";
      assert.equal(url.searchParams.get("period"), "7d");
      const bucket = {
        start: "2026-12-01",
        end_exclusive: "2026-12-02",
        status: "complete",
        metrics: {
          song_views: { [id]: 19 },
          views: 34,
          net_followers: -2,
          like: null,
          save: 0,
          opens: 1,
          institutions: null,
          destinations: { spotify: 1 },
        },
      };
      return respond({
        song_id: song ? id : "",
        period: "7d",
        top_by_views: [id],
        current: bucket,
        previous: { ...bucket, status: "missing_coverage", metrics: null },
        series: Array(14).fill(bucket),
      });
    }
    if (path === "me/analytics/exports") {
      assert.equal(req.headers()["x-cc-request"], "1");
      assert.deepEqual(req.postDataJSON(), { period: "7d", song_id: id });
      return respond({ status: "ready", id });
    }
    if (path === "me/analytics/exports/" + id + "/download")
      return route.fulfill({
        contentType: "text/csv",
        body: "metric,value\r\nviews,34",
      });
    return route.fulfill({ status: 404, json: {} });
  });
  await p.goto(origin + "/account/analytics?period=7d");
  await p.getByRole("button", { name: /Song views.*19/ }).waitFor();
  await p.getByRole("button", { name: "Show likes and saves" }).click();
  await p.locator("a.songStats").getByText("0", { exact: true }).waitFor();
  await p.getByRole("link", { name: /Fixture single/ }).click();
  await p.getByRole("button", { name: /Song views.*34/ }).waitFor();
  await p.getByText("Breakdown unavailable.").waitFor();
  const [file] = await Promise.all([
    p.waitForEvent("download"),
    p.getByRole("button", { name: "Export CSV" }).click(),
  ]);
  assert.match(await readFile(await file.path(), "utf8"), /views,34/);
  denied = true;
  await p.reload();
  await p.getByText("Analytics unavailable").waitFor();
  assert.equal(await p.getByText("Fixture single").count(), 0);
  console.log(
    "Verified configured private analytics and export with local fixtures",
  );
} catch (e) {
  console.error(e);
  process.exitCode = 1;
} finally {
  await browser.close();
  server.close();
  await app.close();
}
