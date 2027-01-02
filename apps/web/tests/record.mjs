import assert from "node:assert/strict";
import { createServer } from "node:http";
import { chromium } from "playwright-core";
import next from "next";
import { fixtureServer } from "./fixture-server.mjs";

const listen = async (server) => {
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  return "http://127.0.0.1:" + server.address().port;
};
const api = createServer((req, res) => {
  if (req.url.startsWith("/v1/charts?")) res.end('{"items":[]}');
  else if (req.url === "/v1/me/following") res.end("[]");
  else res.writeHead(404).end();
});
const backend = await listen(api);
const app = next({ dev: false });
await app.prepare();
process.env.CC_API_ORIGIN = backend;
const server = fixtureServer(app.getRequestHandler());
const origin = await listen(server);
const browser = await chromium.launch({ channel: "chrome" });
try {
  for (const width of [320, 390, 1280]) {
    const p = await browser.newPage({viewport: {width, height: 800}, reducedMotion: "reduce"});
    p.setDefaultTimeout(8000);
    let role = "fan";
    await p.route("**/v1/**", (route) => {
      const path = new URL(route.request().url()).pathname;
      if (path === "/v1/me/role") return route.fulfill({json: {role}});
      if (path === "/v1/me/staff-preparation") return route.fulfill({json: {dashboard_access:true}});
      return route.fulfill({status:404,json:{}});
    });
    const main = p.getByRole("navigation", {name:"Main",exact:true});
    const check = async (name) => {
      assert.equal(await p.evaluate(() => document.documentElement.scrollWidth), width, name);
      if (process.env.CC_SCREEN) await p.screenshot({path:".next/"+name+"-"+width+".png"});
    };
    await p.goto(origin);
    await p.getByText("No charts published yet").waitFor();
    assert.equal(await main.getByRole("link").count(),4);
    assert.equal(await p.locator(".kindSwitch button").last().evaluate(el=>getComputedStyle(el).backgroundColor),"rgba(0, 0, 0, 0)");
    assert.equal(await p.locator(".vinylArt").evaluate(el => getComputedStyle(el).animationName),"none");
    await check("charts");
    const missing = await p.request.get(origin + "/missing-page");
    assert.equal(missing.status(), 404);
    assert.ok((await missing.text()).includes("Page not found"));
    await p.goto(origin + "/missing-page");
    await p.getByText("404 · Page not found").waitFor();
    await check("missing");
    await p.context().addCookies([{domain:"127.0.0.1",path:"/",name:"__Host-cc-access",value:"fixture",secure:true}]);
    await p.goto(origin + "/missing/nested");
    await p.getByText("404 · Page not found").waitFor();
    await p.goto(origin + "/following");
    await p.getByText("No recent releases from your follows.").waitFor();
    await check("following");
    role = "admin";
    await p.emulateMedia({reducedMotion:"no-preference"});
    let release;
    const gate = new Promise(resolve=>{release=resolve});
    await p.route("**/v1/me/role",async route=>{await gate;await route.fulfill({json:{role}})});
    await p.goto(origin + "/account");
    await p.locator(".overlayCC").first().waitFor();
    assert(await p.locator(".overlayCC i").first().evaluate(el=>el.getAnimations().length>0));
    release();
    await p.getByText("Admin Dashboard").waitFor();
    assert.equal(await main.count(),0);
    await check("account");
    await p.getByRole("button",{name:/Workspace menu/}).click();
    await p.getByRole("link",{name:"Public charts"}).click();
    await p.getByText("No charts published yet").waitFor();
    assert.equal(await main.count(),0);
    await p.close();
    console.log("Record screens passed",width);
  }
} catch (e) {
  console.error(e);
  process.exitCode = 1;
} finally {
  await browser.close();
  server.close();
  api.close();
  await app.close();
}
