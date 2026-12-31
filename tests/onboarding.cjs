// Optional real-browser regression check. Run with playwright-core and Chrome installed.
const { chromium } = require("playwright-core");
const { pathToFileURL } = require("node:url");
const assert = require("node:assert/strict");
(async () => {
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  try {
    for (const [width, role] of [
      [320, "fan"],
      [390, "artist"],
      [1280, "google"],
    ]) {
      const p = await browser.newPage({ viewport: { width, height: 800 } });
      p.setDefaultTimeout(2500);
      p.on("pageerror", console.error);
      await p.goto(pathToFileURL(process.cwd() + "/index.html").href);
      const fits = async () =>
        assert.ok(
          await p.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth,
          ),
        );
      const next = () => p.click("#join .dark");
      await fits();
      const code = async (heading) => {
        assert.equal(await p.innerText("#join h1"), heading);
        await p.fill("[name=code]", "000000");
        await next();
        await p.waitForSelector("#accessError:not(:empty)");
        await p.fill("[name=code]", await p.innerText(".demoCode b"));
        await next();
      };
      const verify = async (register = false) => {
        const addPhone = register && role !== "fan";
        assert.equal(await p.locator("[name=phone]").count(), Number(register));
        if (addPhone) await p.fill("[name=phone]", "08012345678");
        if (role === "google") {
          await p.click(".google");
          await p.click(".google");
        } else {
          await p.fill("[name=contact]", "ada@example.com");
          await next();
          await code("Verify your email");
        }
        if (addPhone) await code("Verify your phone");
      };
      await verify(true);
      {
        await p.check(
          "input[value=" + (role === "google" ? "fan" : role) + "]",
        );
        await next();
        await fits();
        await p.fill("[name=name]", "Ada");
        assert.equal(await p.locator("[name=status]").count(), 0);
        await p.click("#campusTrigger");
        await p.fill("#campusMenu input", "obafemi");
        await p.click("#campusResults button");
        await next();
        await fits();
        await p.click(".joinProgress button");
        assert.equal(await p.inputValue("[name=name]"), "Ada");
        await next();
        if (role !== "artist")
          await p.locator("input[type=checkbox]").first().check();
        else await p.fill("textarea", "Lagos singer");
        await next();
      }
      await p.reload();
      await p.waitForSelector(role === "artist" ? "#stats" : ".grid");
      if (role === "fan")
        assert.equal(
          await p.evaluate(
            () => JSON.parse(localStorage["cc.library"]).following.length,
          ),
          1,
        );
      if (role === "artist")
        assert.match(await p.innerText("main"), /Lagos singer/);
      assert.equal(
        await p.evaluate(
          () => JSON.parse(localStorage["cc.profiles.v1"]).verifiedPhone,
        ),
        role === "fan" ? undefined : "+2348012345678",
      );
      await p.click(".avatar");
      const button = (name) => p.getByRole("button", { name, exact: true });
      assert.equal(await button("Settings").count(), 1);
      assert.equal(await p.getByText("Account settings").count(), 0);
      await button("Log out").click();
      await p.reload();
      await verify();
      if (role !== "guest") assert.match(await p.innerText("main"), /Ada/);
      await button("Settings").click();
      await p.reload();
      await p.getByRole("button", { name: /Replay onboarding/ }).click();
      await p.waitForSelector("#join");
      console.log(width, role, "passed");
      await p.close();
    }
  } finally {
    await browser.close();
  }
})();
