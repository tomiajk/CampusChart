const { chromium } = require("playwright-core");
const { pathToFileURL } = require("node:url");
const assert = require("node:assert/strict");
(async () => {
  const browser = await chromium.launch({ channel: "chrome" });
  try {
    for (const width of [320, 1280]) {
      const p = await browser.newPage({ viewport: { width, height: 844 } });
      p.setDefaultTimeout(2400);
      p.on("pageerror", console.error);
      await p.addInitScript(() => {
        localStorage.setItem("cc.identity", "demo@example.com");
        localStorage.setItem("cc.view", "artist");
      });
      await p.goto(pathToFileURL(process.cwd() + "/index.html").href + "#me");
      const click = (t) => p.getByRole("button", { name: t }).first().click();
      const fits = async () =>
        assert.ok(
          await p.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth,
          ),
        );
      const contains = async (t) =>
        assert.ok((await p.innerText("body")).includes(t), t);
      await fits();
      await click("Connect platforms");
      await fits();
      await click("Reconnect");
      await click("Simulate denial");
      await contains("Permission denied");
      await click("Close");
      await click("Reconnect");
      await click("Simulate approval");
      await click("Disconnect");
      await click("Confirm disconnect");
      await contains("Not connected");
      await click("Connect");
      await click("Simulate approval");
      await click("Add song link");
      await fits();
      await click("Night Bus");
      await click("Confirm link");
      await fits();
      await click("Link version");
      await p.getByRole("button", { name: /Night Bus.*SoundCloud/ }).click();
      await click("Confirm link");
      await contains("1,305");
      await contains("3,901");
      await click("Link version");
      const paste = async (url) => {
        await p.fill("input[name=url]", url);
        await click("Preview link");
      };
      await paste("https://open.spotify.com/artist/abc");
      await contains("Wrong link");
      await click("Close");
      await paste("https://music.youtube.com/watch?v=abcdefghijk");
      await contains("Ownership not verified");
      await click("Submit for review");
      await click("Preview review");
      await click("Simulate approval");
      await contains("Stats unavailable");
      await p.reload();
      await contains("Night Bus");
      await click("Link version");
      await paste("https://youtu.be/abcdefghijk");
      await contains("Already linked");
      await click("Close");
      await p.goto(
        pathToFileURL(process.cwd() + "/index.html").href + "#me/release/0",
      );
      await contains("Hidden");
      await fits();
      await p.goto(pathToFileURL(process.cwd() + "/index.html").href + "#me");
      await click("Student verified");
      await click("Preview unverified");
      await click("Add song");
      await contains("Verify your campus first");
      console.log(width, "studio passed");
      await p.close();
    }
  } finally {
    await browser.close();
  }
})();
