import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import next from "next";
import { chromium } from "playwright-core";
import { connected } from "./connected.mjs";
import { audit } from "./accessibility.mjs";

delete process.env.CC_API_ORIGIN;
const app = next({ dev: false });
await app.prepare();
const server = createServer(app.getRequestHandler());
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
let browser, api;
try {
  browser = await chromium.launch({ channel: "chrome" });
  for (const width of [320, 390, 1280]) {
    const page = await browser.newPage({ viewport: { width, height: 850 } });
    page.setDefaultTimeout(10000);
    await page.goto("http://127.0.0.1:" + server.address().port);
    await page.getByRole("heading", { name: "Weekly charts" }).waitFor();
    await page.waitForFunction(() => {
      const img = document.querySelector("aside img");
      return img?.complete && img.naturalWidth > 0;
    });
    await page.locator("aside img").evaluate((img) => img.decode());
    assert.ok(
      await page
        .locator("aside")
        .evaluate((e) => e.offsetHeight >= e.offsetWidth),
    );
    assert.equal(await page.locator("summary").count(), 9);
    if (process.env.CC_SCREEN)
      await page.screenshot({ path: ".next/charts-" + width + ".png" });
    const button = (name) => page.getByRole("button", { name, exact: true });
    const key = (key) => page.keyboard.press(key);
    await key("Tab");
    await page.locator(".skipLink:focus-visible").waitFor();
    await key("Enter");
    await page.locator("main:focus").waitFor();
    await button("Filters").press("Enter");
    await page.locator("dialog[open] :focus").waitFor();
    await key("Tab");
    await page.locator("dialog[open] input:focus").waitFor();
    await key("Escape");
    await page.locator(".filterOpen:focus").waitFor();
    await page.locator(".placement a").first().focus();
    await key("Tab");
    await page.locator(".chartRow summary:focus-visible").waitFor();
    await key("Space");
    await page.locator(".chartRow details[open]").first().waitFor();
    await key("Space");
    await key("Shift+Tab");
    await page.locator(".placement a:focus-visible").waitFor();
    await button("Previous edition").click();
    await button("Filters").click();
    await button("Monthly").click();
    await page.keyboard.press("Escape");
    assert.equal(new URL(page.url()).searchParams.get("edition"), "1");
    await button("Filters").click();
    await page.getByRole("searchbox").fill("Akure");
    await page.getByRole("button", { name: /FUTA/ }).click();
    await button("Apply filters").click();
    await page.getByRole("heading", { name: "Weekly artist chart" }).waitFor();
    assert.equal(new URL(page.url()).searchParams.get("edition"), "1");
    await button("Filters").click();
    await button("Yearly").click();
    await button("Apply filters").click();
    await page.getByRole("heading", { name: "Yearly artist chart" }).waitFor();
    assert(await button("Next edition").isDisabled());
    const history = page.getByRole("button", { name: /^Chart history ·/ });
    await history.click();
    await button("2023").click();
    await history.filter({ hasText: "2023" }).waitFor();
    assert(await button("Previous edition").isDisabled());
    assert.equal(
      await page.evaluate(() => document.documentElement.scrollWidth),
      width,
    );
    await button("Latest").click();
    await button("Filters").click();
    await button("Reset all").click();
    await button("Apply filters").click();
    await page.getByRole("heading", { name: "Weekly charts" }).waitFor();
    await page.getByRole("tab", { name: "Songs" }).click();
    await page.locator("aside strong").getByText("Soft Life").waitFor();
    await button("Previous edition").click();
    await button("Latest").waitFor();
    await button("Previous edition").click();
    const historical = page
      .locator(
        '.placement a[href*="edition%3D2"][href^="/songs/sample-"][href*="-1?from"],.placement a[href*="edition%3D2"][href*="-2?from"]',
      )
      .first();
    const title = await historical.innerText();
    await historical.click();
    await page.getByRole("heading", { name: title, exact: true }).waitFor();
    await page.getByText("Compare all editions").click();
    await page.getByRole("link", { name: /View this chart/ }).click();
    await button("Latest").click();
    await page.locator("aside strong").getByText("Soft Life").waitFor();
    await page.locator("summary").first().press("Enter");
    await page
      .locator("details[open]")
      .getByText("Peak #1 · 8 appearances")
      .waitFor();
    assert.equal(
      await page.evaluate(() => document.documentElement.scrollWidth),
      width,
    );
    await page.locator(".placement a").first().click();
    await page.getByRole("heading", { name: "Soft Life" }).waitFor();
    assert.equal(
      await page.evaluate(() => document.documentElement.scrollWidth),
      width,
    );
    const thumbnail = await page
      .locator(".awards .metal")
      .first()
      .boundingBox();
    assert(
      thumbnail.height >= 44 &&
        Math.abs(thumbnail.height - thumbnail.width) < 1,
    );
    await page.locator(".awards button").first().click();
    await page.getByRole("dialog", { name: "Medal details" }).waitFor();
    await button("Done").click();
    await page.getByRole("link", { name: "See all ›" }).click();
    await page.getByRole("heading", { name: /All medals/ }).waitFor();
    await page.locator(".trophies button").first().click();
    await page.getByRole("link", { name: /View chart/ }).waitFor();
    await button("Done").click();
    await page.getByRole("link", { name: /Back to song/ }).click();
    await page.getByRole("button", { name: "Monthly" }).click();
    await page.getByRole("button", { name: "UNILAG" }).click();
    await page.getByRole("link", { name: /Artist profile/ }).click();
    await page.getByRole("heading", { name: "Amara V", exact: true }).waitFor();
    await page.getByRole("link", { name: "See all ›" }).click();
    await page.getByRole("heading", { name: /All medals/ }).waitFor();
    assert.equal(await page.locator(".trophies button").count(), 4);
    await page.locator(".trophies button").first().click();
    await button("Share medal").click();
    const shareDialog = page.getByRole("dialog", { name: "Share medal" });
    await shareDialog.waitFor();
    assert.equal(
      await shareDialog.evaluate((el) => el.scrollWidth <= el.clientWidth),
      true,
    );
    if (width === 390) {
      const images = new Set();
      for (const theme of ["Vinyl", "Sunburst", "Lilac"]) {
        await button(theme).click();
        const downloading = page.waitForEvent("download");
        await button("Save PNG").click();
        const download = await downloading;
        assert.equal(download.suggestedFilename(), "CampusCharts-medal.png");
        const png = await readFile(await download.path());
        assert.equal(png.subarray(1, 4).toString(), "PNG");
        assert.equal(png.readUInt32BE(16), 1080);
        assert.equal(png.readUInt32BE(20), 1350);
        images.add(png.toString("base64"));
      }
      assert.equal(images.size, 3);
      await page.evaluate(() => {
        Object.defineProperty(navigator, "canShare", {
          configurable: true,
          value: () => true,
        });
        Object.defineProperty(navigator, "share", {
          configurable: true,
          value: async ({ files }) => {
            window.shared = files[0].type;
            throw new DOMException("cancel", "AbortError");
          },
        });
      });
      let downloads = 0;
      page.on("download", () => downloads++);
      await button("Share").click();
      assert.equal(await page.evaluate(() => window.shared), "image/png");
      await page.evaluate(() =>
        Object.defineProperty(navigator, "canShare", { value: () => false }),
      );
      const fallback = page.waitForEvent("download");
      await button("Share").click();
      await fallback;
      await shareDialog.getByText(/Sharing is unavailable/).waitFor();
      assert.equal(downloads, 1);
    }
    await page.keyboard.press("Escape");
    await page.getByRole("link", { name: /Back to artist/ }).click();
    await page.getByRole("button", { name: "Follow", exact: true }).click();
    await page.getByRole("button", { name: "Following" }).waitFor();
    assert.equal(
      await page.evaluate(() => document.documentElement.scrollWidth),
      width,
    );
    await page.getByRole("link", { name: /Palm Trees/ }).click();
    await page.getByRole("heading", { name: "Palm Trees" }).waitFor();
    await page.getByRole("link", { name: /Back to charts/ }).click();
    await page.locator("aside strong").getByText("Soft Life").waitFor();
    const nav = page.getByRole("navigation", { name: "Main" });
    await nav.getByText("Following").click();
    await page.getByRole("heading", { name: "Artists you follow" }).waitFor();
    await page
      .getByRole("link", { name: /Amara V/ })
      .first()
      .waitFor();
    assert.equal(
      await page.evaluate(() => document.documentElement.scrollWidth),
      width,
    );
    await page
      .locator(".discover")
      .getByRole("link", { name: /Soft Life/ })
      .click();
    await page.getByRole("link", { name: /Back to Following/ }).click();
    await page
      .getByRole("link", { name: /Amara V/ })
      .first()
      .click();
    await page.getByRole("button", { name: "Following" }).click();
    await page.getByRole("link", { name: /Back to Following/ }).click();
    await page.getByText("Follow your favourite artists").waitFor();
    await nav.getByText("Explore").click();
    await page.getByText("Rising artists").waitFor();
    assert.equal(
      await page.evaluate(() => document.documentElement.scrollWidth),
      width,
    );
    await page.getByRole("searchbox").fill("Palm");
    await page.getByLabel("Filter by campus").selectOption("UNILAG");
    await page.getByRole("link", { name: /Palm Trees/ }).click();
    await page.getByRole("link", { name: /Back to Explore/ }).click();
    assert.equal(await page.getByRole("searchbox").inputValue(), "Palm");
    assert.equal(
      await page.getByLabel("Filter by campus").inputValue(),
      "UNILAG",
    );
    await page.getByRole("button", { name: "Clear filters" }).click();
    await page.getByText("Clear recent").click();
    await page
      .getByRole("button", { name: "Alté", exact: true })
      .first()
      .click();
    await page
      .getByRole("link", { name: /Dremo J/ })
      .first()
      .click();
    await page.getByRole("heading", { name: "Dremo J", exact: true }).waitFor();
    await nav.getByText("Campuses").click();
    await page
      .getByRole("heading", { name: "Campuses", exact: true })
      .waitFor();
    assert.equal(
      await page.evaluate(() => document.documentElement.scrollWidth),
      width,
    );
    const cards = await page.locator(".schoolCards .campusBanner").evaluateAll(nodes =>
      nodes.map(node => [getComputedStyle(node).backgroundColor, node.querySelector("rect").getAttribute("height")]));
    assert(new Set(cards.map(([color]) => color)).size > 1);
    assert(new Set(cards.map(([,height]) => height)).size > 1);
    await page.getByRole("searchbox").fill("Akure");
    await page.getByRole("button", { name: "Search" }).click();
    await page.getByText("All campuses", { exact: false }).waitFor();
    assert.equal(await page.locator(".schoolCards a").count(), 1);
    await page.locator(".schoolCards a").click();
    await page.getByRole("heading", { name: "FUTA", exact: true }).waitFor();
    assert.equal(
      await page.evaluate(() => document.documentElement.scrollWidth),
      width,
    );
    await page.getByRole("link", { name: /Campus spotlight/ }).click();
    await page.getByRole("button", { name: "FUTA", pressed: true }).waitFor();
    await page.getByRole("link", { name: /Back to campus/ }).click();
    await page.getByRole("link", { name: "Yearly", exact: true }).click();
    await page.locator(".champion").nth(1).getByText("2025").waitFor();
    await page.locator(".champion").nth(1).locator("a").last().click();
    await page.getByRole("heading", { name: "Yearly song chart" }).waitFor();
    await page.getByText("← Campus overview").click();
    await page
      .getByRole("navigation", { name: "Switch campus" })
      .getByText("OAU")
      .click();
    await page.getByRole("heading", { name: "OAU", exact: true }).waitFor();
    await nav.getByText("Explore").click();
    await page
      .locator(".discoverRow.institution")
      .filter({ hasText: "UNILAG" })
      .click();
    await page.getByRole("heading", { name: "UNILAG", exact: true }).waitFor();
    await page.getByRole("link", { name: /Back to Explore/ }).click();
    await page.getByRole("heading", { name: "Explore", exact: true }).waitFor();
    await page.close();
    console.log("Verified chart interactions at", width);
  }
  const id = "00000000-0000-4000-8000-000000000001";
  const edition = {
    id,
    series: id,
    number: 2,
    starts_at: "2026-12-20T23:00:00Z",
    reason: "Updated placements",
  };
  const scope = { kind: "artist", cadence: "weekly", institution: null };
  const responses = {
    "/v1/capabilities": {
      capabilities: [
        "identity.email",
        "identity.recovery",
        "identity.phone",
        "engagement.artist_follows",
        "engagement.artist_likes",
        "engagement.song_likes",
        "engagement.saves",
        "engagement.favourites",
        "discovery.recommendations",
        "discovery.history",
      ],
    },
    "/v1/charts?offset=0": { items: [{ ...edition, ...scope, delayed: true }] },
    ["/v1/editions/" + id]: {
      ...scope,
      edition,
      units_per_point: 60,
      entries: [
        {
          id,
          position: 1,
          units: 90,
          peak: 1,
          appearances: 2,
          movement: "rise",
          position_change: 1,
        },
      ],
    },
    ["/v1/artists/" + id]: {
      artist_id: id,
      username: "fixture_artist",
      primary_genre: "Soul",
      indexing: false,
      sharing: false,
    },
  };
  const oldId = "00000000-0000-4000-8000-000000000007";
  const prior = {
    ...edition,
    id: oldId,
    starts_at: "2026-12-13T23:00:00Z",
    reason: "",
    number: 1,
  };
  responses["/v1/charts/" + id + "/editions?offset=0"] = {
    items: [edition, prior].map((e) => ({ ...scope, ...e, delayed: false })),
  };
  responses["/v1/editions/" + oldId] = {
    ...responses["/v1/editions/" + id],
    edition: prior,
  };
  responses["/v1/artists/" + id + "/badges"] = {
    total: 1,
    items: [
      {
        id: "1",
        subject_id: id,
        subject: "artist",
        code: "test_award",
        cadence: "weekly",
        earned_at: "2026-12-20T23:00:00Z",
        position: 1,
        edition: id,
        slot: 1,
        institution_id: null,
        times_earned: 1,
        revoked_at: null,
      },
    ],
  };
  responses["/v1/badges"] = [
    { code: "test_award", title: "Public champion", subject: "artist" },
  ];
  const privateCookies = [];
  api = createServer((req, res) => {
    if (req.headers.cookie) privateCookies.push(req.headers.cookie);
    const data = responses[req.url];
    res.writeHead(data ? 200 : 404, { "Content-Type": "application/json" });
    res.end(JSON.stringify(data));
  });
  await new Promise((resolve) => api.listen(0, "127.0.0.1", resolve));
  process.env.CC_API_ORIGIN = "http://127.0.0.1:" + api.address().port;
  const page = await browser.newPage();
  page.setDefaultTimeout(10000);
  await page.goto("http://127.0.0.1:" + server.address().port);
  await page.getByText(/Next edition delayed/).click();
  await page.getByText("@fixture_artist").waitFor();
  await page.getByRole("button", { name: "Previous edition" }).click();
  await page.waitForURL("**/editions/" + oldId);
  responses["/v1/charts/" + id + "/editions?offset=50"] = {
    items: [{ ...prior, ...scope, delayed: false }],
  };
  await page.goto(page.url() + "?archive=50");
  await page.getByText("Newer history").waitFor();
  await page.getByRole("button", { name: "Latest" }).click();
  await page.waitForURL("**/editions/" + id);
  await page.getByText("Correction · Updated placements").waitFor();
  await page.getByText("1.5", { exact: true }).waitFor();
  const findings = new Set();
  await audit(page, "/editions/[id]", findings);
  assert.deepEqual([...findings], []);
  assert.equal(new URL(page.url()).pathname, "/editions/" + id);
  await page.getByRole("link", { name: "@fixture_artist" }).click();
  await page.getByRole("heading", { name: "@fixture_artist" }).waitFor();
  await page.getByRole("button", { name: /Public champion/ }).click();
  await page.getByRole("link", { name: /View chart/ }).waitFor();
  assert.equal(
    await page.getByRole("button", { name: "Share medal" }).count(),
    0,
  );
  await page.getByRole("button", { name: "Done" }).click();
  await page.getByText("Chart performance").waitFor();
  await page.getByRole("link", { name: /Back to charts/ }).click();
  await page.getByText("Correction · Updated placements").waitFor();
  const songId = "00000000-0000-4000-8000-000000000002";
  responses["/v1/editions/" + songId] = {
    ...responses["/v1/editions/" + id],
    kind: "song",
    edition: { ...edition, id: songId },
  };
  responses["/v1/songs/" + id] = {
    id,
    artist_id: id,
    metadata: { title: "Fixture track", release_date: "2026-12-19" },
    credits: [{ role: "primary", name: "Fixture" }],
  };
  await page.goto(
    "http://127.0.0.1:" + server.address().port + "/editions/" + songId,
  );
  await page.getByRole("link", { name: "Fixture track" }).click();
  await page.getByRole("heading", { name: "Credits" }).waitFor();
  await page.getByText("Chart performance").waitFor();
  await page.getByRole("link", { name: /Back to charts/ }).click();
  await page.getByRole("link", { name: "Fixture track" }).waitFor();
  assert.equal(new URL(page.url()).pathname, "/editions/" + songId);
  responses["/v1/explore"] = {
    sections: { directory: [{ id, kind: "artist", name: "Test artist" }] },
  };
  responses["/v1/search?q=track"] = {
    items: [{ id, kind: "song", name: "Fixture track" }],
    next_cursor: "",
  };
  const nav = page.getByRole("navigation", { name: "Main" });
  await nav.getByText("Explore").click();
  await page.getByText("Test artist").waitFor();
  await page.getByRole("searchbox").fill("track");
  await page.getByRole("button", { name: "Search" }).click();
  await page.getByRole("link", { name: "Fixture track" }).click();
  await page.getByRole("heading", { name: "Credits" }).waitFor();
  await nav.getByText("Following").click();
  await page.getByText(/Sign in to see/).waitFor();
  responses["/v1/me/following"] = [
    { id, name: "Fixture track", published_at: "2026-12-19T00:00:00Z" },
  ];
  const privateFeed = await fetch(
    "http://127.0.0.1:" + server.address().port + "/following",
    { headers: { cookie: "__Host-cc-access=fixture; other=private" } },
  );
  assert.match(privateFeed.headers.get("cache-control"), /no-store/);
  assert.match(await privateFeed.text(), /Fixture track/);
  assert.deepEqual(privateCookies, ["__Host-cc-access=fixture"]);
  const institution = {
    id,
    initials: "CCU",
    name: "Fixture University",
    state: "Lagos",
  };
  responses["/v1/institutions"] = { items: [institution], next_cursor: "" };
  responses["/v1/institutions/" + id + "/highlights"] = {
    institution,
    sections: {
      weekly_song: [
        {
          kind: "song",
          id,
          name: "Fixture track",
          position: 1,
          edition: songId,
        },
      ],
    },
  };
  await nav.getByText("Campuses").click();
  await page.getByRole("link", { name: /Fixture University/ }).click();
  await page.getByRole("heading", { name: "CCU" }).waitFor();
  await page.getByRole("link", { name: /Full chart › top songs/i }).click();
  await page.getByText("Correction · Updated placements").waitFor();
  assert.equal(new URL(page.url()).pathname, "/editions/" + songId);
  console.log("Verified campus directory, highlights and official edition");
  await connected(page, responses, id, songId);
} catch (error) {
  console.error(error);
  process.exitCode = 1;
} finally {
  api?.close();
  await browser?.close();
  server.close();
  await app.close();
}
