const { chromium } = require("playwright-core");
const { pathToFileURL } = require("node:url");
const assert = require("node:assert/strict");
(async () => {
  const browser = await chromium.launch({ channel: "chrome" });
  try {
    for (const width of [320, 390, 954, 1280]) {
      const p = await browser.newPage({ viewport: { width, height: 732 } });
      p.setDefaultTimeout(2200);
      const errors = [];
      p.on("pageerror", (e) => errors.push(e.message));
      await p.addInitScript(() => {
        localStorage.setItem("cc.identity", "demo@example.com");
        localStorage.setItem("cc.onboarded", "1");
      });
      const url = pathToFileURL(process.cwd() + "/index.html").href;
      await p.goto(url);
      const click = (t) =>
        p.getByRole("button", { name: t, exact: true }).click();
      const fits = async () =>
        assert.ok(
          await p.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth,
          ),
        );
      await fits();
      await p.click("#bell");
      await fits();
      await p.locator(".readDot").first().click();
      await click("Mark all as read");
      await p.reload();
      assert.equal(await p.locator("#bell span").count(), 0);
      await click("Unread · 0");
      await click("View all");
      await p.locator(".readDot").first().click();
      await click("Unread · 1");
      await p.click(".noticeOpen");
      await p.waitForSelector(".grid");
      await p.click(".avatar");
      await click("Artist");
      await p.click("#bell");
      await click("Mark all as read");
      const aligned = await p.locator(".noticeIcon").evaluateAll((icons) =>
        icons.every((icon) => {
          const outer = icon.getBoundingClientRect(),
            inner = icon.querySelector("svg").getBoundingClientRect();
          return (
            Math.abs(outer.left + outer.right - inner.left - inner.right) < 2 &&
            Math.abs(outer.top + outer.bottom - inner.top - inner.bottom) < 2
          );
        }),
      );
      assert.ok(aligned);
      await click("Notification preferences");
      await fits();
      const student = p.getByRole("switch", { name: /Student verification/ });
      await student.uncheck();
      await p.reload();
      assert.equal(await student.isChecked(), false);
      await p.click(".avatar");
      await p
        .getByText(/Student verified/)
        .first()
        .click();
      await click("Preview unverified");
      assert.equal(await p.locator("#bell span").count(), 0);
      await p.click("#bell");
      await click("Notification preferences");
      await student.check();
      await p.click(".avatar");
      await p
        .getByText(/Verification required/)
        .first()
        .click();
      await click("Simulate approval");
      await p.click("#bell");
      await click("Unread · 1");
      await fits();
      assert.match(
        await p.innerText(".noticeOpen"),
        /Student verification approved/,
      );
      await p.click(".noticeOpen");
      await click("Fan");
      await p.click("#bell");
      assert.equal(await p.locator(".fresh").count(), 0);
      await click("Notification preferences");
      await click("Preview sample alerts");
      await click("Weekly charts");
      await p.waitForSelector(".fresh");
      await fits();
      assert.deepEqual(errors, []);
      console.log(width, "notifications passed");
      await p.close();
    }
  } finally {
    await browser.close();
  }
})();
