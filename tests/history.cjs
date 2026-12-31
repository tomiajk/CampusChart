const { chromium } = require("playwright-core");
const { pathToFileURL } = require("node:url");
const assert = require("node:assert/strict");
(async () => {
  const browser = await chromium.launch({ channel: "chrome" });
  try {
    for (const width of [320, 390, 1280]) {
      const p = await browser.newPage({ viewport: { width, height: 844 } });
      p.setDefaultTimeout(2500);
      const errors = [];
      p.on("pageerror", (e) => errors.push(e.message));
      await p.addInitScript(() => localStorage.setItem("cc.onboarded", "1"));
      await p.goto(pathToFileURL(process.cwd() + "/index.html").href);
      const fits = async () =>
        assert.ok(
          await p.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth,
          ),
          p.url(),
        );
      const click = (name) =>
        p.getByRole("button", { name, exact: true }).click();
      await fits();
      await click("Previous edition");
      await p.click(".editionDate");
      await p.locator("dialog .option").nth(4).click();
      const date = await p.innerText(".editionDate");
      await click("Songs");
      await p.click(".hero");
      assert.ok(
        (await p.innerText("#rankPanel")).includes(
          date.replace("⌄", "").trim(),
        ),
      );
      await fits();
      await p.locator("#rankPanel rect").first().click();
      await p.waitForSelector("#rankPanel .rankRow[aria-pressed=true]", {
        state: "attached",
      });
      await p.click("#rankPanel summary");
      assert.equal(await p.locator("#rankPanel button.rankRow").count(), 12);
      await p.locator(".rankRow").nth(3).click();
      await p.locator(".scopeTabs button").last().click();
      await click("Monthly");
      await fits();
      await click("Yearly");
      assert.equal(await p.locator("button.rankRow").count(), 4);
      await p.locator("button.rankRow").last().click();
      await p.click("#rankPanel .outline");
      await fits();
      assert.match(await p.innerText(".editionDate"), /2023/);
      assert.ok(await p.isDisabled('[aria-label="Previous edition"]'));
      await click("Latest");
      await click("Filters");
      await p.getByRole("button", { name: "Weekly", exact: true }).click();
      await click("Apply filters");
      await click("Previous edition");
      await click("Artists");
      await p.click(".hero");
      await p.goBack();
      await p.waitForSelector(".editionDate");
      assert.match(await p.innerText(".editionDate"), /7 – 13 December/);
      assert.deepEqual(errors, []);
      console.log(width, "chart history passed");
      await p.close();
    }
  } finally {
    await browser.close();
  }
})();
