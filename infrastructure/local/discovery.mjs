import assert from "node:assert/strict";

// Exercise UI discovery independently of the real cookie flow.
export async function checkDiscovery(browser, origin) {
  const page = await browser.newPage({ ignoreHTTPSErrors: true });
  page.setDefaultTimeout(60000);
  try {
    let capabilities = [];
    await page.route("**/v1/capabilities", (route) =>
      capabilities === null
        ? route.fulfill({ status: 503 })
        : route.fulfill({ json: { capabilities } }),
    );
    await page.goto(origin + "/sign-up", { waitUntil: "domcontentloaded" });
    await page.getByText("Unavailable right now.", { exact: false }).waitFor();
    for (const flags of [
      [],
      ["identity.email"],
      null,
      ["identity.signup", "identity.email"],
    ]) {
      capabilities = flags;
      const response = page.waitForResponse((r) =>
        r.url().endsWith("/v1/capabilities"),
      );
      await page.evaluate(() => window.dispatchEvent(new Event("focus")));
      await response;
      const available = flags?.includes("identity.signup") ?? false;
      if (!available)
        await page
          .getByText("Unavailable right now.", { exact: false })
          .waitFor();
      else await page.locator("input[name=contact]:enabled").waitFor();
      assert.equal(
        await page.locator("input[name=contact]").isEnabled(),
        available,
      );
      assert.ok(await page.locator("button[value=google]").isDisabled());
    }
  } finally {
    await page.close();
  }
}
