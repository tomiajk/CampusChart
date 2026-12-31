const { chromium } = require("playwright-core");
const { pathToFileURL } = require("node:url");
const assert = require("node:assert/strict");
(async () => {
  const b = await chromium.launch({ channel: "chrome" });
  try {
    for (const width of [954, 320]) {
      const p = await b.newPage({ viewport: { width, height: 820 } });
      p.setDefaultTimeout(5000);
      const errors = [];
      p.on("pageerror", (e) => {
        errors.push(e.message);
        console.error(e.message);
      });
      const base = pathToFileURL(process.cwd() + "/index.html").href;
      await p.addInitScript(() => {
        localStorage.setItem("cc.identity", "demo@example.com");
        localStorage.setItem("cc.onboarded", "1");
      });
      const go = async (path) => {
        await p.goto(base + "#" + path);
        await p.waitForSelector("article");
      };
      const click = (name) =>
        p.getByRole("button", { name, exact: true }).first().click();
      const fits = async () =>
        assert.ok(
          await p.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth,
          ),
        );
      for (const id of [0, 1, 2]) {
        await go("song/" + id + "/0");
        await click("Save song");
        await fits();
      }
      await click("Saved song");
      await click("Save song");
      await click("Like song");
      await go("artist/1");
      await click("Add to favourites");
      await click("Follow");
      await go("artist/2");
      await click("Add to favourites");
      await go("me");
      await fits();
      await p.waitForSelector(".fanBanner");
      await p.screenshot({
        path: process.env.TEMP + "/fanview" + width + ".png",
      });
      await p.locator(".collectionGrid button").first().click();
      await p.reload();
      assert.equal(await p.locator(".fanItem").count(), 3);
      await p.locator(".removeFan").first().click();
      assert.equal(await p.locator(".fanItem").count(), 2);
      await click("Favourite artists");
      assert.equal(await p.locator(".fanItem").count(), 2);
      await click("Liked songs");
      assert.equal(await p.locator(".fanItem").count(), 1);
      await go("me/activity");
      await fits();
      assert.equal(
        await p.locator(".activityTotals strong").first().innerText(),
        "3",
      );
      await p.click(".account .dark");
      await click("Mint");
      await fits();
      const [download] = await Promise.all([
        p.waitForEvent("download"),
        click("Save PNG"),
      ]);
      assert.match(download.suggestedFilename(), /recap/);
      const data = require("node:fs").readFileSync(await download.path());
      assert.equal(data.readUInt32BE(16), 1080);
      assert.equal(data.readUInt32BE(20), 1350);
      await go("me/notifications");
      assert.equal(
        await p.locator(".noticeOpen").filter({ hasText: "Collector" }).count(),
        1,
      );
      await go("me/medals");
      await p
        .locator(".medals button")
        .filter({ hasText: "Collector" })
        .click();
      await p
        .waitForFunction(
          () => document.querySelector("#savebtn")?.disabled === false,
          undefined,
          { polling: 100 },
        )
        .catch(async (error) => {
          console.log(
            errors,
            await p.evaluate(() => [
              document.visibilityState,
              document.querySelector("#savebtn")?.outerHTML,
              document.querySelector("#sharestatus")?.textContent,
            ]),
          );
          throw error;
        });
      assert.deepEqual(errors, []);
      console.log(width, "fan engagement passed");
      await p.close();
    }
  } finally {
    await b.close();
  }
})();
