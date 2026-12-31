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

const id = "00000000-0000-4000-8000-000000000001";
const click = (p, name) => p.getByRole("button", { name, exact: true }).click();
async function review(p, action) {
  await p.getByRole("combobox", { name: "Action" }).selectOption(action);
  if (action === "approve") await p.getByLabel("Approval ID").fill(id);
  const form = p
    .locator("form")
    .filter({ has: p.locator("[name=reason]") })
    .first();
  await form.locator("textarea").fill("Correct duplicate occurrence");
  await form.locator("[name=reference]").fill("CASE-99");
  await form.getByRole("button").click();
}
try {
  for (const width of [320, 390, 1280]) {
    const p = await browser.newPage({ viewport: { width, height: 850 } });
    p.setDefaultTimeout(12000);
    await p.goto(origin + "/staff");
    await p.getByRole("link", { name: "Medals and awards" }).click();
    await click(p, "Find medals");
    await click(p, "Review award 101");
    assert.equal(await p.locator("input:focus").inputValue(), "101");
    await review(p, "propose");
    await p.getByText(/Pending approval ·/).waitFor();
    await p.getByText("3 active awards").waitFor();
    assert.equal(
      await p.evaluate(() => document.documentElement.scrollWidth),
      width,
    );
    if (process.env.CC_SCREEN)
      await p.screenshot({
        path: ".next/award-" + width + ".png",
        fullPage: true,
      });
    await review(p, "approve");
    await p.getByText(/Award 101 revoked/).waitFor();
    await click(p, "Find medals");
    await p.getByText("2 active awards").waitFor();
    await p.getByLabel("Award number").fill("101");
    await review(p, "reconsider");
    await p.getByText(/Manual hold released/).waitFor();
    await click(p, "Load edition");
    await p.getByLabel(/Public correction notice/).fill("Placement updated");
    await p.locator("[name=reference]").last().fill("CASE-55");
    await click(p, "Prepare correction");
    const notice = await p.getByText(/Preview correction prepared/).innerText();
    await p.getByText("Edition review ›").click();
    await p.getByLabel("Proposal ID").fill(notice.slice(-36));
    await click(p, "Load proposal");
    await p.getByText("Sample correction notice").waitFor();
    await p.close();
    console.log("Verified awards at", width);
  }
  process.env.CC_API_ORIGIN = origin;
  const p = await browser.newPage();
  p.setDefaultTimeout(12000);
  let writes = [],
    status = 202;
  const revision = id.slice(0, -1) + "2";
  await p.route("**/v1/**", (route) => {
    const r = route.request(),
      url = new URL(r.url());
    if (r.method() === "GET")
      return route.fulfill({
        json: url.pathname.endsWith("badges")
          ? {
              items: [
                {
                  id: "77",
                  subject: "artist",
                  subject_id: id,
                  code: "weekly_gold",
                  cadence: "weekly",
                  position: 1,
                  earned_at: "2026-12-14T00:00:00Z",
                  institution_id: null,
                  slot: null,
                  times_earned: 1,
                  edition: id,
                  revoked_at: null,
                },
              ],
              total: 1,
            }
          : {
              kind: "artist",
              cadence: "weekly",
              institution: null,
              edition: { id, revision, starts_at: "2026-12-06T23:00:00Z" },
            },
      });
    writes.push([
      url.pathname,
      r.postDataJSON(),
      r.headers()["x-cc-reason"],
      r.headers()["x-cc-approval"],
    ]);
    return route.fulfill(
      status === 204 ? { status } : { status, json: { approval_id: id } },
    );
  });
  await p.goto(origin + "/staff/awards");
  await p.locator("[name=subject]").fill(id);
  await click(p, "Find medals");
  await click(p, "Review award 77");
  await review(p, "propose");
  await p.getByText(/Pending approval ·/).waitFor();
  status = 204;
  await review(p, "approve");
  await p.getByText(/Award 77 revoked/).waitFor();
  assert.deepEqual(writes[0], [
    "/v1/staff/awards/77/revoke",
    { reason: "Correct duplicate occurrence" },
    "CASE-99",
    undefined,
  ]);
  assert.deepEqual(writes[1], [...writes[0].slice(0, 3), id]);
  await p.getByLabel("Award number").fill("77");
  status = 409;
  await review(p, "reconsider");
  await p.getByText(/Record changed/).waitFor();
  assert.equal(writes[2][3], undefined);
  await p.getByLabel("Edition ID").fill(id);
  await click(p, "Load edition");
  await p.getByLabel(/Public correction notice/).fill("Placement updated");
  await p.locator("[name=reference]").last().fill("CASE-55");
  await click(p, "Prepare correction");
  await p.getByText(/Record changed/).waitFor();
  assert.deepEqual(writes.at(-1), [
    "/v1/staff/editions",
    {
      kind: "artist",
      cadence: "weekly",
      previous: revision,
      start: "2026-12-07",
      reason: "Placement updated",
    },
    "CASE-55",
    undefined,
  ]);
  status = 403;
  await review(p, "reconsider");
  await p.getByText(/fresh, independent/).waitFor();
  assert.equal(await p.getByLabel("Award number").inputValue(), "");
  console.log(
    "Verified pending, approval, conflict, correction and denied access",
  );
} catch (e) {
  console.error(e);
  process.exitCode = 1;
} finally {
  await browser.close();
  server.close();
  await app.close();
}
