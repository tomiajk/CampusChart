const { chromium } = require("playwright-core");
const { pathToFileURL } = require("node:url");
const assert = require("node:assert/strict");
(async () => {
  const browser = await chromium.launch({ channel: "chrome" });
  try {
    for (const [width, height] of [
      [954, 732],
      [320, 568],
      [390, 844],
      [1280, 800],
    ]) {
      const p = await browser.newPage({ viewport: { width, height } });
      p.setDefaultTimeout(2500);
      await p.addInitScript(() => localStorage.setItem("cc.onboarded", "1"));
      await p.goto(pathToFileURL(process.cwd() + "/index.html").href);
      const click = (name) =>
        p.getByRole("button", { name, exact: true }).click();
      const centers = await p
        .locator(".editions svg:visible,.editionDate span")
        .evaluateAll((nodes) =>
          nodes.map((node) => {
            const r = node.getBoundingClientRect();
            return r.top + r.height / 2;
          }),
        );
      assert.ok(
        Math.max(...centers) - Math.min(...centers) < 1,
        centers.join(","),
      );
      await click("Filters");
      const overflow = await p
        .locator(".filterBody")
        .evaluate((el) => el.scrollHeight - el.clientHeight);
      if (height >= 732) assert.equal(overflow, 0);
      assert.ok(
        await p
          .locator(".filterFoot")
          .evaluate((el) => el.getBoundingClientRect().bottom <= innerHeight),
      );
      assert.equal(await p.locator("#choices .option").count(), 4);
      await p.fill(".lookup input", "lagos");
      await p.click("#choices button");
      await click("Monthly");
      assert.equal(await p.inputValue(".lookup input"), "lagos");
      await click("Apply filters");
      assert.match(await p.innerText(".tag"), /UNILAG/);
      await click("Filters");
      await click("Reset all");
      await click("Close");
      assert.match(await p.innerText(".tag"), /UNILAG/);
      await click("Filters");
      await click("Reset all");
      await click("Apply filters");
      assert.match(await p.innerText(".tag"), /NATIONWIDE/);
      console.log(width, height, "passed");
      await p.close();
    }
  } finally {
    await browser.close();
  }
})();
