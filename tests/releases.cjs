const { chromium } = require("playwright-core");
const { pathToFileURL } = require("node:url");
const assert = require("node:assert/strict");
(async () => {
  const browser = await chromium.launch({ channel: "chrome" });
  try {
    for (const width of [320, 1280]) {
      const p = await browser.newPage({ viewport: { width, height: 820 } });
      p.setDefaultTimeout(2300);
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
          p.url(),
        );
      const has = async (t) =>
        assert.ok((await p.innerText("body")).includes(t), t);
      await click("Add song");
      await click("Enter details");
      await fits();
      await p.fill("[name=title]", "Market Day");
      await p.fill("[name=features]", "Seyi B, Mira Sol");
      await p.fill("[name=date]", "2026-12-01");
      await click("Save draft");
      await p.reload();
      await has("Draft");
      await fits();
      await click("Complete submission");
      await click("Review submission");
      await click("Submit release");
      await click("Simulate review");
      await click("Request changes");
      await has("Changes requested");
      await click("Edit and resubmit");
      await click("Review submission");
      await click("Submit release");
      await click("Simulate review");
      await click("Approve and publish");
      await has("Published");
      await p.click("#bell");
      await has("Submission received");
      await has("Changes requested");
      await p
        .locator(".noticeOpen")
        .filter({ hasText: "Release published" })
        .first()
        .click();
      assert.equal(new URL(p.url()).hash, "#me/release/3");
      await has("Market Day");
      await p.goto(base + "#explore");
      await p.fill(".discoverHead input", "Mira Sol");
      await p
        .locator("#discoverBody .row")
        .filter({ hasText: "Market Day" })
        .click();
      await p.waitForSelector("dialog[open]");
      await p.click("dialog .close");
      await p.goto(base + "#campus/FUTA");
      await click("Market Day");
      await p.waitForSelector("dialog[open]");
      await p.click("dialog .close");
      await p.goto(base + "#campus/OAU");
      assert.ok(!(await p.innerText("main")).includes("Market Day"));
      await fits();
      await p.goto(base + "#artist/0");
      await has("Market Day");
      await has("Seyi B, Mira Sol");
      await click("Report incorrect attribution");
      await p.fill("[name=correction]", "Missing guest");
      await click("Submit report");
      await has("Report pending");
      await p.click("dialog .close");
      await p.goto(base + "#me/release/3");
      await click("Archive");
      await click("Confirm archive");
      await has("Archived");
      await p.goto(base + "#explore");
      await p.fill(".discoverHead input", "Market Day");
      await has("No matches");
      await p.goto(base + "#campus/FUTA");
      assert.ok(!(await p.innerText("main")).includes("Market Day"));
      await p.goto(base + "#artist/0");
      assert.ok(!(await p.innerText("main")).includes("Market Day"));
      await p.goto(base + "#me/release/3");
      await click("Restore as draft");
      await click("Save draft");
      await has("Draft");
      await p.goto(base + "#me/add");
      await p.fill(
        "[name=url]",
        "https://open.spotify.com/track/1234567890123456789012",
      );
      await click("Preview link");
      await p.fill("#matchSong input", "River");
      await click("Submit for review");
      await click("Complete submission");
      await has("No live catalogue lookup");
      await fits();
      assert.deepEqual(errors, []);
      console.log(width, "release management passed");
      await p.close();
    }
  } finally {
    await browser.close();
  }
})();
