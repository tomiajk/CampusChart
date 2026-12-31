const { chromium } = require("playwright-core");
const assert = require("node:assert/strict");
const base = require("node:url").pathToFileURL(
  process.cwd() + "/index.html",
).href;
(async () => {
  const browser = await chromium.launch({ channel: "chrome" });
  try {
    const p = await browser.newPage({ viewport: { width: 320, height: 760 } });
    p.setDefaultTimeout(3000);
    p.on("pageerror", console.error);
    const visit = (s) => p.goto(base + "#me/" + s);
    const click = (name) =>
      p.getByRole("button", { name, exact: true }).first().click();
    const verify = async () => {
      const code = await p.innerText("dialog .demoCode b");
      await p.fill(
        "dialog [name=code]",
        code === "111111" ? "222222" : "111111",
      );
      await click("Verify and continue");
      await p.waitForSelector("dialog [role=alert]:not(:empty)");
      await p.fill("dialog [name=code]", code);
      await click("Verify and continue");
    };
    await p.goto(base);
    await p.evaluate(() => {
      rememberIdentity("test@example.com");
      saveUser();
      localStorage.setItem("cc.onboarded", "1");
      localStorage.setItem("unrelated", "kept");
    });
    await visit("security");
    await p.reload();
    await click("Connect Google");
    await p.click("#confirmAction");
    await click("Disconnect Google");
    await p.click("#confirmAction");
    assert.equal(await p.evaluate(() => identity), "test@example.com");
    await visit("privacy");
    await p.getByLabel("Hide artist bio").check();
    await p.reload();
    assert.ok(await p.getByLabel("Hide artist bio").isChecked());
    await visit("security");
    await click("Add phone");
    await p.fill("dialog [name=contact]", "08012345678");
    await click("Get verification code");
    await verify();
    await click("Change phone");
    await p.keyboard.press("Escape");
    await visit("edit");
    const upload = async () => {
      await p
        .locator("#edituser input[type=file]")
        .first()
        .setInputFiles("artists.png");
      await click("Use image");
    };
    await upload();
    await p.reload();
    assert.ok(!(await p.evaluate(() => user.fan.photo)));
    await upload();
    await click("Save changes");
    assert.ok(
      await p.evaluate(() => user.fan.photo?.startsWith("data:image/jpeg")),
    );
    await visit("sessions");
    await click("Sign out other devices");
    await p.click("#confirmAction");
    await p.waitForSelector("text=No other sessions.");
    await click("Log out");
    await click("Recover account");
    await p.fill("dialog [name=contact]", "08012345678");
    await click("Get recovery code");
    await verify();
    await p.fill("dialog [name=contact]", "changed@example.com");
    await click("Get verification code");
    await verify();
    assert.equal(await p.evaluate(() => identity), "changed@example.com");
    await visit("become");
    await p.fill("[name=stage]", "Test artist");
    await p.fill("[name=styleName]", "Soul");
    await click("Create artist profile");
    assert.equal(await p.evaluate(() => role), "artist");
    await visit("delete");
    await p.fill(".manageForm input", "DELETE");
    await click("Delete permanently");
    await p.waitForSelector("#join");
    assert.deepEqual(
      await p.evaluate(() =>
        Object.keys(localStorage).filter((k) => k !== "cc.signedOut"),
      ),
      ["unrelated"],
    );
    console.log("Account checks passed");
  } finally {
    await browser.close();
  }
})();
