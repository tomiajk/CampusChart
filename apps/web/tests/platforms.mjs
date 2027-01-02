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
const root = "/account/platforms";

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
    await p.goto(origin + root);
    await p.getByText(/Only artist profiles/).waitFor();
    await link("My profile").click();
    await button(/^Artist$/).click();
    await link(/Connect platforms/).click();
    const yt = p.locator(".providerCC.youtube");
    const sc = p.locator(".providerCC.soundcloud");
    const click = (card, name) =>
      card.getByRole("button", { name, exact: true }).click();
    await yt.getByText(/Connected ·/).waitFor();
    await fits();
    if (process.env.CC_SCREEN)
      await p.screenshot({
        path: ".next/platforms-" + width + ".png",
        fullPage: true,
      });
    await click(sc, "Reconnect");
    await click(sc, "Simulate denial");
    await sc.getByText(/Permission denied/).waitFor();
    await click(sc, "Reconnect");
    await click(sc, "Simulate approval");
    await click(yt, "Simulate expiry");
    await click(yt, "Disconnect");
    await click(yt, "Cancel");
    await click(yt, "Disconnect");
    await click(yt, "Confirm disconnect");
    await button(/Spotify/).click();
    const field = p.getByLabel("Artist profile URL");
    await field.fill("https://open.spotify.com/track/1234567890123456789012");
    await button("Save link").click();
    await p.getByText(/Enter a public/).waitFor();
    await field.fill(
      "https://open.spotify.com/artist/1234567890123456789012?si=demo",
    );
    await button("Save link").click();
    await p.getByText("Profile link saved.").waitFor();
    await p.reload();
    await yt.getByText("Not connected").waitFor();
    await sc.getByText(/Connected ·/).waitFor();
    await button(/Spotify.*Manage/).click();
    assert.equal(
      await field.inputValue(),
      "https://open.spotify.com/artist/1234567890123456789012",
    );
    await button("Remove link").click();
    await p.getByText("Profile link removed.").waitFor();
    await link(/Account settings/).click();
    await link(/Connected music platforms/).click();
    await link(/^Add song$/).click();
    await p.getByText("From connected accounts").click();
    await p.getByText(/After Hours · Sample/).waitFor();
    await link(/Manage connections/).click();
    await p.waitForURL(origin + root);
    await p.close();
    console.log("Verified platform management at", width);
  }
  process.env.CC_API_ORIGIN = origin;
  const p = await browser.newPage();
  p.setDefaultTimeout(9000);
  const id = "00000000-0000-4000-8000-000000000011";
  const external_id = "UC" + "a".repeat(22);
  let unavailable = false;
  let grants = [
    {
      id,
      external_id,
      provider: "youtube",
      primary_account: false,
      state: "connected",
    },
  ];
  let links = { youtube: "https://www.youtube.com/@ada" };
  await p.route("**/v1/**", (route) => {
    const req = route.request();
    const path = new URL(req.url()).pathname.slice(4);
    const reply = (json) => route.fulfill({ json });
    if (path === "capabilities")
      return reply({
        capabilities: [
          "integrations.account_connections",
          "integrations.youtube",
          "integrations.imports",
          "integrations.profile_links",
          "integrations.song_links",
        ],
      });
    if (req.method() !== "GET")
      assert.equal(req.headers()["x-cc-request"], "1");
    if (unavailable && path === "me/connections")
      return route.fulfill({ status: 404, json: {} });
    if (unavailable && req.method() === "PATCH")
      return route.fulfill({ status: 409, json: {} });
    if (path === "me/role") return reply({ role: "artist" });
    if (path.startsWith("me/profiles/")) {
      if (req.method() === "PATCH") {
        const body = req.postDataJSON();
        assert.equal(body.version, 1);
        links = body.details.streaming_links;
      }
      return reply({
        role: path.endsWith("artist") ? "artist" : "fan",
        artist_id: id,
        version: 1,
        username: "Ada",
        institution_id: id,
        suspended: false,
        details: { streaming_links: links },
      });
    }
    if (path === "me/connections") return reply(grants);
    if (path === "me/connections/youtube" && req.method() === "POST") {
      assert.equal(req.postDataJSON().channel_id, external_id);
      return reply({
        authorization_url:
          "https://accounts.google.com/o/oauth2/v2/auth?state=fixture",
      });
    }
    if (path.startsWith("me/connections/youtube")) {
      assert.equal(req.postDataJSON().connection_id, id);
      if (req.method() === "DELETE") grants = [];
      else grants[0].primary_account = true;
      return route.fulfill({ status: 204 });
    }
    return route.fulfill({ status: 404, json: {} });
  });
  await p.goto(origin + root);
  const click = (name) => p.getByRole("button", { name, exact: true }).click();
  await click("Make primary");
  await p.getByText(/· Primary/).waitFor();
  await click("Disconnect");
  await click("Confirm disconnect");
  await p.getByLabel("YouTube channel ID").fill(external_id);
  await click("Connect YouTube");
  const consent = p.getByRole("link", { name: /Continue with Google/ });
  // Keep the fixture on loopback. Simulate returning from the provider
  // without granting access or loading any external page.
  await consent.evaluate((a) => {
    a.addEventListener("click", (event) => event.preventDefault(), {
      once: true,
    });
  });
  await consent.click();
  const refreshed = p.waitForResponse(origin + "/v1/me/connections");
  await p.evaluate(() => window.dispatchEvent(new Event("focus")));
  await refreshed;
  await consent.waitFor({ state: "detached" });
  await p.getByLabel("YouTube channel ID").waitFor();
  await p.getByRole("button", { name: /SoundCloud/ }).click();
  await p.getByLabel("Artist profile URL").fill("https://soundcloud.com/ada");
  await click("Save link");
  await p.getByText("Profile link saved.").waitFor();
  assert.deepEqual(links, {
    youtube: "https://www.youtube.com/@ada",
    soundcloud: "https://soundcloud.com/ada",
  });
  console.log(
    "Verified channel management, consent handoff and profile replacement",
  );
  unavailable = true;
  await p.reload();
  await p.getByText("YouTube account access is unavailable.").waitFor();
  await p.getByRole("button", { name: /SoundCloud.*Manage/ }).click();
  await click("Remove link");
  await p.getByText(/Profile changed. Reload before editing/).waitFor();
  assert.equal(links.soundcloud, "https://soundcloud.com/ada");
  console.log("Verified disabled access and stale profile edits");
} catch (e) {
  console.error(e);
  process.exitCode = 1;
} finally {
  await browser.close();
  server.close();
  await app.close();
}
