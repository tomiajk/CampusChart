import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";

// Simulate the test user's authenticator from the manual enrollment key.
export function code(secret, step) {
  const bits = Array.from(secret, (c) =>
    "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567".indexOf(c).toString(2).padStart(5, "0"),
  ).join("");
  const key = Buffer.from(bits.match(/.{8}/g).map((byte) => parseInt(byte, 2)));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const digest = createHmac("sha1", key).update(counter).digest();
  return String(
    (digest.readUInt32BE(digest[19] & 15) & 0x7fffffff) % 1000000,
  ).padStart(6, "0");
}
export async function enroll(ctx, worker, inbox) {
  const page = await ctx.newPage();
  const button = (name) => page.getByRole("button", { name, exact: true });
  async function submit(name, path, status) {
    const result = page.waitForResponse(
      (r) => r.url().endsWith("/v1/" + path) && r.request().method() === "POST",
    );
    await button(name).click();
    const res = await result;
    assert.equal(res.status(), status, path);
    return res;
  }
  await page.goto("/account/settings");
  await page.getByText("Sign-in & recovery", { exact: true }).click();
  await submit("Set up authenticator", "me/factor", 403);
  const field = page.getByLabel("Code sent to your email");
  await field.waitFor();
  let next = Date.now() + 60000;
  await worker();
  const initial = inbox.get("candidate@example.test");
  assert.ok(initial, "Missing setup email");
  await field.fill(initial);
  await submit("Verify email", "me/factor", 200);
  const panel = page
    .locator("section")
    .filter({ has: page.getByRole("heading", { name: "Authenticator app" }) })
    .last();
  const secret = await panel.locator("code").innerText();
  let step = Math.floor(Date.now() / 30000);
  const current = code(secret, step);
  const input = panel.locator("input[name=code]");
  await input.fill(current);
  await submit("Confirm authenticator", "me/factor/confirm", 200);
  await button("I saved my backup codes").waitFor();
  const codes = await panel.locator("code").allTextContents();
  assert.equal(new Set(codes).size, 10);
  await button("I saved my backup codes").click();
  assert.equal(await panel.locator("code").count(), 0);
  console.log("Authenticator enrollment and backup code dismissal passed");

  async function verify(name, path, status) {
    await delay(Math.max(next, (step + 1) * 30000) - Date.now() + 250);
    inbox.delete("candidate@example.test");
    await button("Request email code").click();
    await page.locator('input[name="factor"]').waitFor();
    next = Date.now() + 60000;
    await worker();
    const email = inbox.get("candidate@example.test");
    assert.ok(email, "Missing verification email");
    step = Math.floor(Date.now() / 30000);
    await page.locator('input[name="code"]').fill(email);
    await page.locator('input[name="factor"]').fill(code(secret, step));
    return submit(name, path, status);
  }
  return {
    async accept(id) {
      await page.goto("/staff/invitations");
      await page.locator('input[name="invitation"]').fill(id);
      await page.locator('input[name="reference"]').fill("CASE-1916");
      await button("Continue to verification").click();
      const response = await verify(
        "Verify and accept",
        "staff/invitations/" + id + "/accept",
        201,
      );
      return response.json();
    },
    async login() {
      await page.goto("/staff/operations");
      await verify("Open staff session", "staff/session", 204);
      await page.getByRole("heading", { name: "Service snapshot" }).waitFor();
      const disabled = await ctx.request.delete("/v1/me/factor", {
        headers: { "X-CC-Request": "1" },
      });
      assert.equal(disabled.status(), 403);
      console.log(
        "Independent email and authenticator step-up and staff removal protection passed",
      );
    },
  };
}
