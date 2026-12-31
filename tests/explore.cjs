const { chromium } = require("playwright-core");
const { pathToFileURL } = require("node:url");
const assert = require("node:assert/strict");
(async () => {
  const b = await chromium.launch({ channel: "chrome" });
  try {
    for (const width of [320, 390, 954, 1280]) {
      const p = await b.newPage({ viewport: { width, height: 820 } });
      const errors = [];
      p.on("pageerror", (e) => errors.push(e.message));
      p.setDefaultTimeout(2300);
      await p.addInitScript(() => {
        localStorage.setItem("cc.identity", "demo@example.com");
        localStorage.setItem("cc.onboarded", "1");
        localStorage.setItem(
          "cc.library",
          JSON.stringify({ following: [1], reactions: { "artist-0": -1 } }),
        );
      });
      await p.goto(pathToFileURL(process.cwd() + "/index.html").href);
      const click = (name) =>
        p.getByRole("button", { name, exact: true }).first().click();
      const fits = async () =>
        assert.ok(
          await p.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth,
          ),
        );
      await click("Explore");
      await fits();
      const picks = await p.innerText(".artistPicks");
      assert.ok(
        picks.includes("Tobi Grey") &&
          !picks.includes("Amara V") &&
          !picks.includes("Kayo"),
      );
      const search = p.locator(".discoverHead input");
      await search.fill("city lights");
      await p.locator("#discoverBody .row").first().click();
      await p.waitForSelector("#rankPanel");
      assert.match(p.url(), /#song\/0\/1$/);
      await p.goBack();
      await search.waitFor();
      assert.equal(await search.inputValue(), "city lights");
      await click("Clear filters");
      await p.reload();
      await click("city lights");
      await click("Clear filters");
      await click("Clear recent");
      assert.equal(await p.getByText("Recent", { exact: true }).count(), 0);
      await click("Afrobeats");
      await p.selectOption(".exploreFilters select", "FUTA");
      await fits();
      assert.match(await p.innerText("#discoverBody"), /Tobi Grey/);
      assert.doesNotMatch(await p.innerText("#discoverBody"), /Amara V/);
      await click("Clear filters");
      await search.fill("alte");
      await click("Artists");
      assert.match(await p.innerText("#discoverBody"), /Dremo J/);
      await search.fill("zzzz");
      await click("Back to Explore");
      await click("UNILAG");
      await p.locator("#discoverBody .row").last().click();
      await p.waitForSelector('[data-school="UNILAG"]');
      assert.deepEqual(errors, []);
      console.log(width, "explore passed");
      await p.close();
    }
  } finally {
    await b.close();
  }
})();
