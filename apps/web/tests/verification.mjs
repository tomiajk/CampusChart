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
const root = "/account/verification";
const status = root + "/status";
try {
  for (const width of [320, 390, 1280]) {
    const p = await browser.newPage({ viewport: { width, height: 800 } });
    p.setDefaultTimeout(9000);
    const link = (name) => p.getByRole("link", { name });
    const button = (name) => p.getByRole("button", { name });
    const fits = async () =>
      assert.equal(
        await p.evaluate(() => document.documentElement.scrollWidth),
        width,
      );
    await p.goto(origin + root);
    await p.waitForURL(origin + "/sign-in");
    await p.evaluate(() =>
      localStorage.setItem(
        "cc.preview.account",
        JSON.stringify({
          role: "fan",
          name: "Ada",
          campus: "OAU",
          genre: "",
          bio: "",
          google: false,
          email: "ada@example.com",
          active: true,
        }),
      ),
    );
    await p.goto(origin + status);
    await p.getByText(/only available to artist profiles/).waitFor();
    await link("My profile").click();
    await button(/^Artist$/).click();
    await link(/Artist verification/).click();
    await button("Simulate approval").waitFor();
    await fits();
    if (process.env.CC_SCREEN)
      await p.screenshot({ path: ".next/verification-" + width + ".png" });
    await button("Simulate approval").click();
    await p.waitForURL(origin + status);
    await p.reload();
    await p.getByText(/Student verified/).waitFor();
    await fits();
    await link("Account settings").click();
    await link("Verification status").click();
    await p.getByText(/Student verified/).waitFor();
    await p.locator(".noticeBell").click();
    await p
      .locator(".noticeOpen")
      .filter({ hasText: "Student verification approved" })
      .click();
    await p.waitForURL(origin + status);
    await link("Artist verification").click();
    await button("Preview unverified").click();
    await p.getByText(/Verification required/).waitFor();
    const count = await p.evaluate(() => {
      const saved = JSON.parse(localStorage.getItem("cc.preview.account"));
      saved.alerts = { "artist.student": false };
      localStorage.setItem("cc.preview.account", JSON.stringify(saved));
      return saved.inboxes.artist.length;
    });
    await link("Artist verification").click();
    await button("Simulate approval").click();
    await p.getByText(/Student verified/).waitFor();
    const after = await p.evaluate(() => {
      const saved = JSON.parse(localStorage.getItem("cc.preview.account"));
      saved.campus = "FUTA";
      localStorage.setItem("cc.preview.account", JSON.stringify(saved));
      return saved.inboxes.artist.length;
    });
    assert.equal(after, count);
    await p.reload();
    await p.getByText(/Verification required/).waitFor();
    await p.close();
    console.log("Verified sample approval, inbox and reset at", width);
  }
  process.env.CC_API_ORIGIN = origin;
  const p = await browser.newPage();
  p.setDefaultTimeout(9000);
  const id = "00000000-0000-4000-8000-000000000011";
  let badge, available = false;
  await p.route("**/v1/**", (route) => {
    const req = route.request();
    assert.equal(req.method(), "GET");
    const path = new URL(req.url()).pathname;
    if (path === "/v1/me/artist-verification" && available)
      return route.fulfill({ json: { state: "verified" } });
    if (path === "/v1/me/role") return route.fulfill({ json: { role: "artist" } });
    if (path.startsWith("/v1/me/profiles/"))
      return route.fulfill({
        json: {
          role: path.endsWith("artist") ? "artist" : "fan",
          artist_id: id,
          version: 1,
          username: "Ada",
          institution_id: id,
          suspended: false,
        },
      });
    if (path === "/v1/artists/" + id)
      return route.fulfill({ json: { artist_id: id, artist_verified: badge } });
    return route.fulfill({ status: 404, json: {} });
  });
  await p.goto(origin + status);
  await p.getByText(/couldn’t confirm/).waitFor();
  badge = false;
  await p.getByRole("button", { name: "Try again" }).click();
  await p.getByText("Artist not verified").waitFor();
  badge = true;
  await p.reload();
  await p.getByText("Verified artist", { exact: true }).waitFor();
  await p.getByRole("link", { name: "Artist verification" }).click();
  await p.getByText(/Could not confirm your request/).waitFor();
  available = true;
  await p.getByRole("button", { name: "Check again" }).click();
  await p.getByRole("status").filter({ hasText: "Verified artist" }).waitFor();
  assert.equal(
    await p.getByRole("button", { name: "Simulate approval" }).count(),
    0,
  );
  console.log("Verified read-only artist status and retry");
} catch (e) {
  console.error(e);
  process.exitCode = 1;
} finally {
  await browser.close();
  server.close();
  await app.close();
}
