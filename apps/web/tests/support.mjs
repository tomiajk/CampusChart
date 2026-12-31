import assert from "node:assert/strict";
import { createServer } from "node:http";
import next from "next";
import { chromium } from "playwright-core";
delete process.env.CC_API_ORIGIN;
const app = next({ dev: false });
await app.prepare();
const server = createServer(app.getRequestHandler());
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const origin = "http://127.0.0.1:" + server.address().port;
const browser = await chromium.launch({ channel: "chrome" });

const root = origin + "/staff/support";
const click = (p, name) => p.getByRole("button", { name, exact: true }).click();
const account = (p) => p.getByLabel("Account ID", { exact: true });
const ref = (p) => p.getByLabel(/^Case reference/);
const submit = (p) => click(p, "Look up account");
try {
  for (const width of [320, 390, 1280]) {
    const p = await browser.newPage({ viewport: { width, height: 850 } });
    p.setDefaultTimeout(15000);
    await p.goto(origin + "/staff");
    await p.getByRole("link", { name: "Customer support" }).click();
    await submit(p);
    await p.getByText("k***@***").waitFor();
    await click(p, "Use …102");
    assert.equal(await p.getByText("k***@***").count(), 0);
    await ref(p).fill("CASE-102");
    await submit(p);
    await p.getByText("a***@***").waitFor();
    assert.equal(
      await p.evaluate(() => document.documentElement.scrollWidth),
      width,
    );
    if (process.env.CC_SCREEN)
      await p.screenshot({
        path: ".next/support-" + width + ".png",
        fullPage: true,
      });
    await click(p, "Finish case lookup");
    assert.equal(await account(p).inputValue(), "");
    assert.equal(await ref(p).inputValue(), "");
    assert.equal(await p.getByText("a***@***").count(), 0);
    await p.close();
    console.log("Verified masked lookup at", width);
  }
  process.env.CC_API_ORIGIN = origin;
  const p = await browser.newPage();
  p.setDefaultTimeout(15000);
  const id = "abcdef00-0000-4000-8000-000000000104",
    data = { id, email: "z***@***", created_at: "2026-12-11T00:00:00Z" };
  let requests = [],
    status = 200,
    json = data,
    delay = false,
    release;
  const gate = new Promise((resolve) => (release = resolve));
  await p.route("**/v1/**", async (route) => {
    const r = route.request();
    requests.push([
      r.method(),
      r.url(),
      r.headers()["x-cc-reason"],
      r.postData(),
    ]);
    if (delay) await gate;
    await route.fulfill({ status, json }).catch(() => {});
  });
  await p.goto(root);
  await account(p).fill(id.toUpperCase());
  await ref(p).fill("private@example.org");
  await submit(p);
  await p.getByText(/valid case reference/).waitFor();
  assert.equal(requests.length, 0);
  await ref(p).fill("HELP-12");
  await submit(p);
  await p.getByText(data.email).waitFor();
  assert.deepEqual(requests, [
    ["GET", origin + "/v1/staff/support/" + id, "HELP-12", null],
  ]);
  assert.equal(p.url(), root);
  assert.ok(
    await p.evaluate(
      () =>
        ![JSON.stringify(sessionStorage), JSON.stringify(localStorage)].some(
          (s) => s.includes("HELP-12") || s.includes("z***@***"),
        ),
    ),
  );
  await ref(p).fill("HELP-13");
  assert.equal(await p.getByText(data.email).count(), 0);
  delay = true;
  const sent = p.waitForRequest((r) => r.url().includes("/staff/support/"));
  await submit(p);
  await sent;
  await click(p, "Clear lookup");
  release();
  delay = false;
  await account(p).fill(id);
  await ref(p).fill("HELP-14");
  json = { ...data, email: "private@example.org" };
  await submit(p);
  await p.getByText(/Could not verify/).waitFor();
  assert.equal(await p.getByText("private@example.org").count(), 0);
  status = 404;
  await submit(p);
  await p.getByText(/No account available/).waitFor();
  status = 200;
  json = data;
  await submit(p);
  await p.getByText(data.email).waitFor();
  status = 403;
  await submit(p);
  await p.getByText(/Support access requires/).waitFor();
  assert.equal(await p.getByText(data.email).count(), 0);
  assert.equal(await account(p).inputValue(), "");
  assert.equal(await ref(p).inputValue(), "");
  await p.getByRole("heading", { name: "Staff sign-in" }).waitFor();
  console.log(
    "Verified case header, cancellation, unmasked response, missing account and denial",
  );
} catch (e) {
  console.error(e);
  process.exitCode = 1;
} finally {
  await browser.close();
  server.close();
  await app.close();
}
