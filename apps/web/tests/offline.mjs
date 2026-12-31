import assert from "node:assert/strict";
import { createServer } from "node:http";
import next from "next";
import { chromium } from "playwright-core";
import { audit } from "./accessibility.mjs";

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
  if (req.url === "/v1" + path)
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
const key = "cc.offline.charts.v1";
try {
  const context = await browser.newContext({
    viewport: { width: 320, height: 800 },
  });
  const page = await context.newPage();
  page.setDefaultTimeout(12000);
  const visit = (url) =>
    page.goto(origin + url, { waitUntil: "domcontentloaded" });
  const waitSaved = (path) =>
    page.waitForFunction(
      ([key, path]) =>
        JSON.parse(localStorage.getItem(key) ?? "[]")[0]?.path === path,
      [key, path],
    );
  const snapshots = () =>
    page.evaluate((key) => JSON.parse(localStorage.getItem(key)), key);
  // Seed prior and unrelated caches before the first registration.
  await visit("/offline.html");
  await page.evaluate(async () => {
    await caches.open("campuscharts-reader-old");
    await caches.open("unrelated");
  });
  await visit("/");
  await page.waitForFunction(() => navigator.serviceWorker.controller);
  assert.equal(
    await page.evaluate(() => caches.has("campuscharts-reader-old")),
    false,
  );
  assert.equal(await page.evaluate(() => caches.delete("unrelated")), true);
  await waitSaved("/");
  const manifest = await page.evaluate(async () =>
    (await fetch(document.querySelector("link[rel=manifest]").href)).json(),
  );
  assert.equal(manifest.display, "standalone");
  assert.equal(manifest.start_url, "/");
  for (const size of [192, 512]) {
    const icon = manifest.icons.find(
      (i) => i.sizes === size + "x" + size && i.purpose === "any",
    );
    assert.deepEqual(
      await page.evaluate(async (src) => {
        const image = new Image();
        image.src = src;
        await image.decode();
        return [image.naturalWidth, image.naturalHeight];
      }, icon.src),
      [size, size],
    );
  }
  await context.setOffline(true);
  await page.getByRole("link", { name: /View saved charts/ }).click();
  await page.getByText("Kayo", { exact: true }).waitFor();
  await visit("/");
  await page.reload();
  await page.getByText("Kayo", { exact: true }).waitFor();
  await page.getByText(/Could not reach live charts/).waitFor();
  await context.setOffline(false);
  await page.getByText("Try live charts").click();
  await page.getByRole("tab", { name: "Songs" }).click();
  await waitSaved("/?tab=songs");
  for (let i = 1; i <= 5; i++) {
    await page.getByRole("button", { name: "Previous edition" }).click();
    await waitSaved("/?tab=songs&edition=" + i);
  }
  assert.equal((await snapshots()).length, 5);
  await page.getByRole("link", { name: "Offline charts" }).click();
  await page.getByRole("combobox").selectOption({ index: 1 });
  const errors = new Set();
  await audit(page, "/offline.html", errors);
  assert.deepEqual([...errors], []);
  await page.getByRole("button", { name: "Clear offline charts" }).click();
  assert.equal(await snapshots(), null);
  await page.reload();
  await page.getByText(/No recent charts/).waitFor();

  process.env.CC_API_ORIGIN = await listen(api);
  await visit(path + "?private=sentinel");
  await waitSaved(path);
  assert(!JSON.stringify(await snapshots()).includes("sentinel"));
  const missing = path.slice(0, -1) + "9";
  await visit(missing);
  assert.equal(
    await page.getByText("Offline charts", { exact: true }).count(),
    0,
  );
  await context.setOffline(true);
  await visit(path);
  await page.getByText("<b>Fixture song</b>", { exact: true }).waitFor();
  assert.equal(await page.locator("tbody b").count(), 0);
  assert.match(await page.locator("#title").innerText(), /Revision 3/);
  assert.equal(await page.locator("tbody td").last().innerText(), "1.5");
  await visit(missing);
  await page.getByText(/That edition is not saved/).waitFor();
  await visit("/");
  await page.getByText("<b>Fixture song</b>", { exact: true }).waitFor();
  const cached = await page.evaluate(() => caches.keys());
  assert.equal(cached.length, 1);
  assert.deepEqual(
    await page.evaluate(
      async (name) =>
        (await (await caches.open(name)).keys()).map((req) => req.url),
      cached[0],
    ),
    [origin + "/offline.html"],
  );
  for (const route of ["/account", "/staff", "/v1/me/library", "/sign-in"]) {
    const other = await context.newPage();
    await assert.rejects(other.goto(origin + route), /net::ERR_/);
    await other.close();
  }
  await page.evaluate((key) => {
    const items = JSON.parse(localStorage.getItem(key));
    items[0].saved = 1;
    localStorage.setItem(key, JSON.stringify(items));
  }, key);
  await visit("/offline.html");
  await page.getByText(/No recent charts/).waitFor();
  await page.evaluate((key) => localStorage.setItem(key, "broken"), key);
  await page.reload();
  await page.getByText(/Could not read saved charts/).waitFor();
  await context.setOffline(false);
  await page.addInitScript(() => {
    Object.defineProperty(window, "localStorage", {
      get() {
        throw new DOMException("Storage blocked", "SecurityError");
      },
    });
  });
  await visit(path);
  await page.getByText(/Storage unavailable/).waitFor();
  await page.getByText("1.5", { exact: true }).waitFor();
  console.log(
    "Verified install assets, offline snapshots, eviction, private bypass and reconnection",
  );
} finally {
  await browser.close();
  server.close();
  api.close();
  await app.close();
}
