const { chromium } = require("playwright-core");
const { pathToFileURL } = require("node:url");
const assert = require("node:assert/strict");
const fs = require("node:fs");
(async () => {
  const browser = await chromium.launch({ channel: "chrome" });
  try {
    for (const width of [320, 954, 1280]) {
      const p = await browser.newPage({ viewport: { width, height: 800 } });
      p.setDefaultTimeout(4000);
      const errors = [];
      p.on("pageerror", (e) => errors.push(e.message));
      await p.addInitScript(() => {
        localStorage.setItem("cc.identity", "demo@example.com");
        localStorage.setItem("cc.view", "artist");
      });
      const base = pathToFileURL(process.cwd() + "/index.html").href;
      await p.goto(base + "#me");
      const click = (t) => p.getByRole("button", { name: t }).first().click();
      const fits = async () =>
        assert.ok(
          await p.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth,
          ),
        );
      await click("Artist analytics");
      await fits();
      assert.equal(await p.locator(".audienceSplit .flex").count(), 3);
      for (const days of ["7 days", "28 days", "12 weeks"]) {
        await click(days);
        for (const field of [
          "Net followers",
          "Song views",
          "Song likes",
          "Saves",
          "Link clicks",
        ]) {
          await p
            .locator(".insightTiles button")
            .filter({ hasText: field })
            .click();
          const summary = await p
            .locator(".insightTiles [aria-pressed=true] strong")
            .innerText();
          const values = await p
            .locator(".insightGrid")
            .first()
            .locator(".insightBar strong")
            .allInnerTexts();
          const num = (v) => Number(v.replaceAll(",", ""));
          assert.equal(
            num(summary),
            values.reduce((a, b) => a + num(b), 0),
          );
          await fits();
        }
      }
      await click("After Hours");
      await fits();
      assert.equal(
        await p.locator(".periods [aria-pressed=true]").innerText(),
        "12 weeks",
      );
      await p.getByText("Compare weeks").click();
      assert.equal(await p.locator("tbody tr").count(), 12);
      await click("7 days");
      const [download] = await Promise.all([
        p.waitForEvent("download"),
        click("Export CSV"),
      ]);
      const csv = fs.readFileSync(await download.path(), "utf8");
      assert.match(csv, /After Hours/);
      const value = await p
        .locator(".insightTiles button")
        .first()
        .locator("strong")
        .innerText();
      assert.ok(
        csv.includes(
          '"Overview","Total","Song views","' + value.replaceAll(",", "") + '"',
        ),
      );
      await click("All songs");
      await p.reload();
      await fits();
      assert.equal(
        await p.locator(".periods [aria-pressed=true]").innerText(),
        "7 days",
      );
      const totals = await p.innerText(".insightTiles");
      await p.evaluate(() => {
        studio().songs[0].versions[0].stats = ["989898", "113", "121"];
        saveUser();
      });
      await p.reload();
      assert.equal(await p.innerText(".insightTiles"), totals);
      await p.evaluate(() => {
        studio().songs.push({ title: "Untracked", versions: [] });
        saveUser();
      });
      await p.reload();
      await click("Untracked");
      await p.waitForSelector("text=Analytics unavailable");
      assert.ok(await p.isDisabled(".reportTop .outline"));
      assert.deepEqual(errors, []);
      console.log(width, "analytics passed");
      await p.close();
    }
  } finally {
    await browser.close();
  }
})();
