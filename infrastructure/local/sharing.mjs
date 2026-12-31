import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { profileFixture } from "./profile-fixture.mjs";

export async function checkSharing(options) {
  const { admin, browser, origin, release } = options;
  const { session, artist, call, contexts } = profileFixture(
    options,
    "sharing",
  );
  try {
    const owner = await session();
    const campus = (
      await admin.query(
        "select id from membership.institution where initials='LTU'",
      )
    ).rows[0].id;
    const profile = await call(owner, artist, 201, {
      username: "Public Muse",
      version: 0,
      institution_id: campus,
      details: { primary_genre: "Soul" },
    });
    const id = profile.artist_id;
    const guest = await browser.newContext({
      baseURL: origin,
      ignoreHTTPSErrors: true,
    });
    contexts.push(guest);
    await guest.addInitScript(() =>
      Object.defineProperty(navigator, "clipboard", {
        value: {
          writeText: async (text) => {
            window.copiedLink = text;
          },
        },
      }),
    );
    const page = await guest.newPage();
    page.setDefaultTimeout(12000);
    const button = (name) => page.getByRole("button", { name, exact: true });
    async function target(kind, key, path) {
      const result = await call(guest, "share/" + kind + "/" + key);
      assert.equal(result.path, path);
      await button("Copy share link").click();
      await page.getByText("Link copied.", { exact: true }).waitFor();
      assert.equal(await page.evaluate(() => window.copiedLink), origin + path);
      await page.getByText("Share card", { exact: true }).click();
    }
    async function card(format, style, w, h) {
      await page.getByLabel("Card format").selectOption(format);
      await page.getByLabel("Card style").selectOption(style);
      const [file] = await Promise.all([
        page.waitForEvent("download"),
        button("Download PNG").click(),
      ]);
      const bytes = await readFile(await file.path());
      assert.equal(bytes.subarray(0, 8).toString("hex"), "89504e470d0a1a0a");
      assert.deepEqual(
        [bytes.readUInt32BE(16), bytes.readUInt32BE(20)],
        [w, h],
      );
      await file.delete();
    }
    const path = "/artists/" + id;
    await page.goto("/@public%20muse");
    await page.waitForURL(origin + path);
    await target("artist", id, path);
    await card("square", "night", 1080, 1080);
    await card("portrait", "paper", 1080, 1350);
    const changed = await call(
      owner,
      artist,
      200,
      {
        version: profile.version,
        username: "Muse Écho",
        privacy: { sharing: false, follower_count: false },
      },
      "PATCH",
    );
    await call(guest, "share/artist/" + id, 404);
    await call(guest, "share/artist/" + id + "/card", 404);
    await button("Copy share link").click();
    await page.getByText(/Sharing is unavailable/).waitFor();
    await page.goto("/@Public%20Muse");
    await page.waitForURL(origin + path);
    await page.getByLabel("Public engagement").waitFor();
    assert.equal(await button("Copy share link").count(), 0);
    assert.equal(
      (await call(guest, "engagement/artist/" + id)).followers,
      undefined,
    );
    assert.equal(
      await page.getByLabel("Public engagement").innerText(),
      "0 likes",
    );
    await call(
      owner,
      artist,
      200,
      { version: changed.version, privacy: { sharing: true } },
      "PATCH",
    );
    await page.goto("/@Muse%20%C3%89cho");
    await target("artist", id, path);
    assert.equal((await guest.request.get("/@MissingArtist")).status(), 404);
    console.log(
      "Handle resolution, rename, privacy, hidden counters and sharing restoration passed",
    );
    await page.goto("/campuses/" + campus);
    await target("institution", campus, "/campuses/" + campus);
    await card("wide", "paper", 1200, 630);
    {
      const song = release.song;
      await page.goto("/songs/" + song);
      await target("song", song, "/songs/" + song);
    }
    await card("story", "night", 1080, 1920);
    console.log("Guest share destinations and all four PNG dimensions passed");
  } finally {
    await Promise.all(contexts.map((c) => c.close()));
  }
}
