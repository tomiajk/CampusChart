import assert from "node:assert/strict";

// Only in-memory fixtures receive lifecycle mutations.
export async function lifecycle(browser, origin, id) {
  const p = await browser.newPage({ viewport: { width: 320, height: 800 } });
  p.setDefaultTimeout(10000);
  let deleted = false,
    fresh = false;
  const mutations = [];
  await p.route("**/v1/**", (route) => {
    const req = route.request();
    const path = new URL(req.url()).pathname;
    const reply = (status, json) => route.fulfill({ status, json });
    if (req.method() !== "GET")
      assert.equal(req.headers()["x-cc-request"], "1");
    if (path === "/v1/me/role") return reply(200, { role: "fan" });
    if (path === "/v1/me/profiles/fan")
      return deleted
        ? reply(403, {})
        : reply(200, {
            role: "fan",
            username: "Test fan",
            version: 3,
            institution_id: id,
            suspended: false,
          });
    if (path === "/v1/auth/challenges") {
      assert.equal(req.postDataJSON().purpose, "reauth");
      return reply(202, { challenge_id: id });
    }
    if (path === "/v1/auth/verify") {
      const body = req.postDataJSON();
      assert.equal(body.purpose, "reauth");
      assert.equal(body.challenge_id, id);
      if (body.code !== "123456") return reply(401, {});
      fresh = true;
      return route.fulfill({ status: 204 });
    }
    if (path === "/v1/me" || path === "/v1/me/restore") {
      assert(fresh);
      fresh = false;
      assert.equal(req.method(), deleted ? "POST" : "DELETE");
      mutations.push(path);
      deleted = !deleted;
      return route.fulfill({ status: deleted ? 202 : 204 });
    }
    return reply(404, {});
  });
  const click = (name) => p.getByRole("button", { name, exact: true }).click();
  await p.goto(origin + "/account/settings");
  await click("Delete account");
  await click("Cancel");
  await click("Delete account");
  await click("Send verification code");
  assert.equal(await p.locator('input[name="code"]').count(), 0);
  await p.getByLabel("Type DELETE to confirm").fill("DELETE");
  await click("Send verification code");
  await p.getByLabel("Email verification code").fill("000000");
  await click("Delete account");
  await p.getByText(/Could not confirm deletion/).waitFor();
  assert.deepEqual(mutations, []);
  await p.getByLabel("Email verification code").fill("123456");
  await click("Delete account");
  await p.waitForURL(origin + "/sign-in");
  assert(deleted);
  // Simulate a new sign-in with a pending deletion.
  await p.goto(origin + "/account");
  await click("Requested deletion? Restore account");
  await click("Send verification code");
  await p.getByLabel("Email verification code").fill("123456");
  await click("Restore account");
  await p.getByRole("heading", { name: "My library" }).waitFor();
  assert.deepEqual(mutations, ["/v1/me", "/v1/me/restore"]);
  await p.close();
  console.log(
    "Verified cancellation, fresh proof, scheduled deletion and restoration",
  );
}
