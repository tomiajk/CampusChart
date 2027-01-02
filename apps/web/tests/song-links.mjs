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
const root = "/account/studio";
const url = "https://www.youtube.com/watch?v=abcdefghijk";
const id = "00000000-0000-4000-8000-000000000011";
try {
  for (const width of [320, 390, 1280]) {
    const p = await browser.newPage({ viewport: { width, height: 850 } });
    p.setDefaultTimeout(9000);
    const click = (name) =>
      p.getByRole("button", { name, exact: true }).click();
    await p.goto(origin);
    await p.evaluate(() =>
      localStorage.setItem(
        "cc.preview.account",
        JSON.stringify({
          role: "artist",
          name: "Ada",
          campus: "OAU",
          genre: "Soul",
          bio: "",
          active: true,
          google: false,
          email: "ada@example.com",
        }),
      ),
    );
    await p.goto(origin + "/account/platforms");
    await p.getByRole("link", { name: /Platform versions/ }).click();
    await p.getByRole("link", { name: /Link a track/ }).click();
    await p.fill("[name=url]", "https://youtu.be/abcdefghijk");
    await click("Preview link");
    await p.selectOption("[name=song]", { label: "City Lights" });
    await p.getByRole("checkbox").check();
    await click("Link version");
    await p.getByText("Ownership pending").waitFor();
    await click("Preview ownership review");
    await click("Simulate approval");
    await click("Make preferred");
    await p.reload();
    await p.getByText(/· Preferred/).waitFor();
    assert.equal(
      await p.getByRole("link", { name: /Listen/ }).getAttribute("href"),
      url,
    );
    await p.goto(origin + root + "/new");
    await p.fill("[name=url]", url);
    await click("Preview link");
    await p.getByText(/belongs to City Lights/).waitFor();
    await p.getByRole("link", { name: "View song" }).click();
    await click("Unlink");
    await click("Confirm unlink");
    await p.getByText(/No versions linked/).waitFor();
    await p.goto(origin + root + "/00000000-0000-4000-8000-000000000000");
    await p.getByText("18,420").waitFor();
    await p.getByText("Hidden", { exact: true }).waitFor();
    await p.getByText(/Connection expired/).waitFor();
    assert.equal(
      await p.evaluate(() => document.documentElement.scrollWidth),
      width,
    );
    if (process.env.CC_SCREEN)
      await p.screenshot({
        path: ".next/versions-" + width + ".png",
        fullPage: true,
      });
    await p.close();
    console.log(
      "Verified link matching, ownership, duplicate and versions at",
      width,
    );
  }
  process.env.CC_API_ORIGIN = origin;
  const p = await browser.newPage();
  p.setDefaultTimeout(9000);
  const click = (name) => p.getByRole("button", { name, exact: true }).click();
  let stale = true;
  let rows = [],
    declaration,
    proof,
    preferred,
    removed;
  const path = "me/songs/" + id + "/links";
  await p.route("**/v1/**", (route) => {
    const req = route.request(),
      key = new URL(req.url()).pathname.slice(4);
    const reply = (json) => route.fulfill({ json });
    if (key === "capabilities")
      return reply({
        capabilities: [
          "integrations.account_connections",
          "integrations.youtube",
          "integrations.imports",
          "integrations.profile_links",
          "integrations.song_links",
        ],
      });
    if (key === "me/role") return reply({ role: "artist" });
    if (key.startsWith("me/profiles/"))
      return reply({
        role: key.endsWith("artist") ? "artist" : "fan",
        artist_id: id,
        version: 1,
        username: "Ada",
        institution_id: id,
        suspended: false,
      });
    if (key === "me/songs/" + id)
      return reply({
        id,
        version: 1,
        metadata: { title: "Blue" },
        head: 1,
        archived: false,
        published: null,
        submissions: [],
      });
    if (key === "me/connections")
      return reply([
        {
          id,
          provider: "youtube",
          external_id: "UC" + "a".repeat(22),
          primary_account: true,
          state: "connected",
        },
      ]);
    if (key === "me/connections/youtube/preview")
      return reply({ url, title: "Video" });
    if (key === path + "/preview")
      return reply({
        claim_id: id,
        song_title: "Blue",
        artist: "Ada",
        version_type: "original",
        destination: { url, provider: "youtube" },
      });
    if (key === path) {
      if (req.method() === "GET") return reply(rows);
      const body = req.postDataJSON();
      if (body.evidence) {
        proof = body;
        rows = [{ ...rows[0], state: "confirmed", version: 3, feedback: null }];
      } else {
        declaration = body;
        rows = [
          {
            id,
            url,
            provider: "youtube",
            version: 2,
            state: "evidence_required",
            feedback: "Supply attribution",
          },
        ];
      }
      return route.fulfill({ status: 204 });
    }
    if (key === "me/links/" + id + "/prefer") {
      if (stale) {
        stale = false;
        return route.fulfill({ status: 409, json: {} });
      }
      preferred = req.postDataJSON();
      rows = [{ ...rows[0], preferred: true, version: 4 }];
      return route.fulfill({ status: 204 });
    }
    if (key === "me/links/" + id && req.method() === "DELETE") {
      removed = req.postDataJSON();
      rows = [];
      return route.fulfill({ status: 204 });
    }
    return route.fulfill({ status: 404, json: {} });
  });
  await p.goto(origin + root + "/" + id);
  await click("＋ Link version");
  await p.getByText("From connected accounts").click();
  await p.getByLabel("YouTube video ID").fill("abcdefghijk");
  await click("Preview video");
  await p.getByText("Connected video · Video").waitFor();
  await p.getByText("Blue · Ada · original").waitFor();
  await p.getByRole("checkbox").check();
  await click("Link version");
  await p.getByText(/Supply attribution/).waitFor();
  assert.deepEqual(declaration, { claim_id: id, declaration: true });
  assert.equal(await p.getByText("Simulate approval").count(), 0);
  await p.getByLabel("Private ownership evidence").fill("Fixture permission");
  await p.getByRole("checkbox").check();
  await click("Resubmit for review");
  await click("Make preferred");
  await p.getByText(/claim changed/).waitFor();
  await click("Refresh versions");
  await click("Make preferred");
  await p.getByText(/· Preferred/).waitFor();
  assert.deepEqual(proof, {
    claim_id: id,
    version: 2,
    declaration: true,
    evidence: "Fixture permission",
  });
  assert.deepEqual(preferred, { version: 3 });
  await click("Unlink");
  await click("Confirm unlink");
  await p.locator(".versionCC").waitFor({ state: "detached" });
  assert.deepEqual(removed, { version: 4 });
  console.log(
    "Verified connected video preview, declaration, evidence and versioned changes",
  );
} catch (e) {
  console.error(e);
  process.exitCode = 1;
} finally {
  await browser.close();
  server.close();
  await app.close();
}
