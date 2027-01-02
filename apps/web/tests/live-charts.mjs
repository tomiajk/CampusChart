import assert from "node:assert/strict";
import { createServer } from "node:http";
import next from "next";
import { chromium } from "playwright-core";

delete process.env.CC_API_ORIGIN;
const app = next({ dev: false });
await app.prepare();
const server = createServer(app.getRequestHandler());
const listen = async (server) => {
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  return "http://127.0.0.1:" + server.address().port;
};
const origin = await listen(server);
const id = "00000000-0000-4000-8000-000000000001";
const path = "/editions/" + id;
const api = createServer((req, res) => {
  if (req.url === "/v1/charts?offset=0")
    res.end(JSON.stringify({ items: [{
      id, kind: "song", cadence: "weekly", institution: null, delayed: false,
      starts_at: "2026-12-20T23:00:00Z", number: 3, reason: "",
    }] }));
  else if (req.url === "/v1" + path)
    res.end(
      JSON.stringify({
        kind: "song",
        cadence: "weekly",
        institution: null,
        edition: {
          id,
          starts_at: "2026-12-20T23:00:00Z",
          number: 3,
          reason: "",
        },
        units_per_point: 60,
        entries: [
          {
            id,
            position: 1,
            units: 90,
            peak: 1,
            appearances: 1,
            movement: "new",
            position_change: null,
          },
        ],
      }),
    );
  else if (req.url === "/v1/songs/" + id)
    res.end(JSON.stringify({ metadata: { title: "<b>Fixture song</b>" } }));
  else res.writeHead(404).end();
});
const browser = await chromium.launch({ channel: "chrome" });
try {
  process.env.CC_API_ORIGIN = await listen(api);
  const page = await browser.newPage();
  await page.setViewportSize({ width: 320, height: 700 });
  await page.goto(origin + "/?kind=artist");
  assert.equal(await page.locator(".kindSwitch button").count(),2);
  await page.getByRole("button", {name:"Songs",exact:true}).click();
  await page.locator('a[href="' + path + '"]').first().waitFor();
  await page.goto(origin + "/?kind=obsolete");
  await page.getByRole("button",{name:"Artists",pressed:true}).waitFor();
  await page.getByRole("button",{name:"Songs",exact:true}).click();
  await page.locator('a[href="' + path + '"]').first().waitFor();
  await page.goto(origin + "/manifest.webmanifest");
  await page.evaluate(async () => {
    localStorage.setItem("cc.offline.charts.v1", "old");
    await caches.open("campuscharts-reader-v1");
    await caches.open("unrelated");
  });
  await page.goto(origin + path);
  await page.getByText("Fixture song", { exact: false }).first().waitFor();
  await page.waitForFunction(
    async () =>
      !localStorage.getItem("cc.offline.charts.v1") &&
      !(await caches.has("campuscharts-reader-v1")),
  );
  assert.ok(await page.evaluate(() => caches.has("unrelated")));
  assert.equal(
    (await page.request.get(origin + "/offline.html")).status(),
    404,
  );
  await page.context().setOffline(true);
  await assert.rejects(page.reload());
} finally {
  await browser.close();
  api.close();
  server.close();
  await app.close();
}
