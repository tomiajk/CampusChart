const { chromium } = require("playwright-core");
const { pathToFileURL } = require("node:url");
const assert = require("node:assert/strict");
(async () => {
  const browser = await chromium.launch({ channel: "chrome" });
  try {
    const base = pathToFileURL(process.cwd() + "/index.html").href;
    for (const width of [320, 761, 954, 1280]) {
      const p = await browser.newPage({ viewport: { width, height: 800 } });
      p.setDefaultTimeout(2300);
      const errors = [];
      p.on("pageerror", (err) => errors.push(err.message));
      await p.addInitScript(() => localStorage.setItem("cc.onboarded", "1"));
      await p.goto(base);
      const click = (name) =>
        p.getByRole("button", { name, exact: true }).click();
      await click("Campuses");
      for (const code of ["FUTA", "UNILAG", "OAU"]) {
        await click(code);
        await p.waitForSelector('[data-school="' + code + '"]');
        assert.equal(await p.innerText("h1"), code);
        assert.ok(
          await p.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth,
          ),
        );
        const leader = await p
          .locator(".campusGrid .name")
          .first()
          .evaluate((el) => el.firstChild.textContent);
        await click("Full " + code + " artist chart");
        assert.equal(await p.innerText(".hero strong"), leader);
        assert.match(await p.innerText(".hero .tag"), new RegExp(code));
        await p.goBack();
        await p.waitForSelector("#champions");
        await click("Yearly");
        await p.locator("#champions .championRow button").nth(2).click();
        assert.match(await p.innerText(".editionDate"), /2025/);
        assert.match(await p.innerText(".hero .tag"), new RegExp(code));
        await p.goBack();
        await p.waitForSelector(".campusPage");
      }
      await p.locator(".campusGrid .row").first().click();
      assert.match(await p.innerText(".scopeTabs [aria-pressed=true]"), /OAU/);
      await p.goBack();
      await p.reload();
      await p.waitForSelector('[data-school="OAU"]');
      assert.deepEqual(errors, []);
      console.log(width, "campuses passed");
      await p.close();
    }
  } finally {
    await browser.close();
  }
})();
