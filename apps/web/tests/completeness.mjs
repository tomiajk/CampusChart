import { readdirSync } from "node:fs";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import next from "next";
import { chromium } from "playwright-core";
import { audit } from "./accessibility.mjs";
delete process.env.CC_API_ORIGIN;
const app = next({ dev: false });
await app.prepare();
const server = createServer(app.getRequestHandler());
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const origin = "http://127.0.0.1:" + server.address().port;
const browser = await chromium.launch({ channel: "chrome" });

const routes = readdirSync("src/app", { recursive: true })
  .map((s) => s.replaceAll("\\", "/"))
  .filter((s) => /(^|\/)page\.tsx$/.test(s))
  .map((s) => "/" + s.replace(/\/?page\.tsx$/, ""));
function match(path) {
  return routes.find(
    (route) =>
      route === path ||
      (route.includes("[id]") &&
        new RegExp("^" + route.replace("[id]", "[^/]+") + "$").test(path)),
  );
}
const visited = new Set(),
  edges = new Map(),
  incoming = new Map(),
  errors = new Set();
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  page.setDefaultTimeout(15000);
  page.on("pageerror", (err) =>
    errors.add(new URL(page.url()).pathname + " " + err.message.slice(0, 100)),
  );
  async function visit(path) {
    const response = await page.goto(origin + path);
    assert.equal(response.status(), 200, path);
    await page.locator("body").waitFor();
    // Wait for client-rendered account and staff navigation before sampling anchors.
    if (path.startsWith("/staff/") || path === "/staff")
      await page
        .getByRole("navigation", { name: "Staff navigation" })
        .waitFor();
    if (path === "/account")
      await page.locator('a[href="/account/settings"]').first().waitFor();
    if (path === "/account/settings")
      await page.locator('a[href="/staff"]').waitFor();
    if (path === "/account/studio")
      await page.locator('a[href^="/account/studio/"]').first().waitFor();
    if (path === "/account/analytics")
      await page.locator('a[href^="/account/analytics/"]').first().waitFor();
    if (path === "/staff/moderation")
      await page.locator(".staffRow").first().waitFor();
    const current = new URL(page.url()).pathname;
    await audit(page, path, errors);
    if (current !== path) errors.add(path + " redirected to " + current);
    const source = match(current);
    visited.add(source);
    if (!edges.has(source)) edges.set(source, new Set());
    const links = await page.evaluate(() =>
      [...document.links]
        .filter((a) => a.origin === location.origin)
        .map((a) => a.pathname),
    );
    for (const url of links) {
      if (url === "/offline.html") continue; // Static reader exercised by offline.mjs.
      const route = match(url);
      if (!route) {
        errors.add(path + " links to unknown " + url);
        continue;
      }
      edges.get(source).add(route);
      if (route !== source && !incoming.has(route)) incoming.set(route, url);
    }
  }
  for (const path of ["/", "/sign-in", "/sign-up", "/explore", "/campuses"])
    await visit(path);
  for (const role of ["fan", "artist"]) {
    await page.evaluate(
      (role) =>
        localStorage.setItem(
          "cc.preview.account",
          JSON.stringify({
            active: true,
            email: "example@example.org",
            google: false,
            name: "Ada",
            role,
            campus: "OAU",
            genre: "Soul",
            bio: "",
          }),
        ),
      role,
    );
    await visit("/account");
    await visit("/account/settings");
    if (role === "fan") await visit("/following");
  }
  for (const path of routes.filter(
    (r) => !r.includes("[id]") && !visited.has(r),
  ))
    await visit(path);
  for (const path of [
    "/artists/sample-0",
    "/songs/sample-0",
    "/campuses/FUTA",
    "/artists/sample-0/medals",
    "/songs/sample-0/medals",
  ])
    await visit(path);
  await visit("/account/studio/new");
  for (const route of routes.filter((r) => !visited.has(r) && incoming.has(r)))
    await visit(incoming.get(route));
  console.log(
    "Preview route patterns",
    visited.size,
    "of",
    routes.length,
    "Missing",
    routes.filter((r) => !visited.has(r)),
  );
  console.log(
    "No inbound anchor observed",
    routes.filter((r) => !incoming.has(r)),
  );
  // Official editions require the configured fixture in browser.mjs.
  const official = ["/editions/[id]"];
  assert.deepEqual(
    routes.filter((r) => !visited.has(r)),
    official,
  );
  assert.deepEqual(
    routes.filter((r) => !incoming.has(r)),
    official,
  );
  // Combine both authenticated roles and guest navigation. An isolated
  // group of pages can have inbound links but still be unreachable.
  const reachable = new Set(["/", "/account"]);
  for (const source of reachable)
    for (const dest of edges.get(source) ?? []) reachable.add(dest);
  assert.deepEqual(
    routes.filter((r) => !reachable.has(r)),
    official,
  );
  for (const error of errors) console.log(error);
  assert.equal(errors.size, 0);
} catch (e) {
  console.error(e);
  process.exitCode = 1;
} finally {
  await browser.close();
  server.close();
  await app.close();
}
