import assert from "node:assert/strict";
import { fixtureServer } from "./fixture-server.mjs";
import next from "next";
import { chromium } from "playwright-core";
delete process.env.CC_API_ORIGIN;
const app = next({ dev: false });
await app.prepare();
const server = fixtureServer(app.getRequestHandler());
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const origin = "http://127.0.0.1:" + server.address().port;
const browser = await chromium.launch({ channel: "chrome" });
const root = "/account/cases";
const id = "00000000-0000-4000-8000-000000000011";
const ticket = "00000000-0000-4000-8000-000000000012";
const due = "2099-01-01T00:00:00Z";
const created_at = "2026-12-20T12:00:00Z";
const studio = "/account/studio/";
try {
  for (const width of [320, 390, 1280]) {
    const p = await browser.newPage({ viewport: { width, height: 820 } });
    p.setDefaultTimeout(9000);
    const click = (name) =>
      p.getByRole("button", { name, exact: true }).click();
    await p.goto(origin + "/songs/sample-0");
    await click("Report incorrect attribution");
    const modal = p.getByRole("dialog");
    await modal.getByText("Report attribution").waitFor();
    await modal.getByLabel("Issue").selectOption("featured");
    await p.getByLabel("Suggested correction").fill("Private fixture");
    if (process.env.CC_SCREEN)
      await p.screenshot({ path: ".next/report-" + width + ".png" });
    await click("Submit report");
    await modal.getByText("Report pending").waitFor();
    await p.reload();
    await click("Report incorrect attribution");
    await modal.getByText("Report pending").waitFor();
    await modal.getByRole("link", { name: /View report status/ }).click();
    await p.getByText(/Missing featured artist/).waitFor();
    await p.goto(origin + "/artists/sample-0");
    const avatar = await p.locator(".artistHero .portrait").boundingBox();
    const heading = await p.locator(".artistHero h1").boundingBox();
    assert(avatar.x + avatar.width <= heading.x);
    if (process.env.CC_SCREEN) await p.screenshot({path:".next/artist-"+width+".png"});
    await click("Report artist");
    await modal.getByLabel("Issue").selectOption("rights");
    for (const key of [
      "contact",
      "authority",
      "work",
      "basis",
      "remedy",
      "explanation",
    ])
      await modal
        .locator("[name=" + key + "]")
        .fill(key === "contact" ? "ada@example.com" : "Private fixture");
    await modal.getByRole("checkbox").check();
    assert(await modal.evaluate((el) => el.scrollWidth <= el.clientWidth));
    await click("Submit dispute");
    await modal.getByText("Report pending").waitFor();
    assert(
      !/Private fixture|ada@example/.test(
        await p.evaluate(() => JSON.stringify(localStorage)),
      ),
    );
    await p.evaluate(
      ({ id, ticket }) =>
        localStorage.setItem(
          "cc.preview.account",
          JSON.stringify({
            role: "artist",
            name: "Ada",
            campus: "OAU",
            genre: "Soul",
            bio: "",
            active: true,
            google: false,
            email: "artist@example.com",
            studio: [
              {
                id,
                metadata: { title: "Daybreak" },
                archived: false,
                head: 1,
                version: 1,
                published: null,
                links: [],
                submissions: [
                  { id: ticket, state: "changes_requested", revision: 1 },
                ],
              },
            ],
          }),
        ),
      { id, ticket },
    );
    await p.goto(origin + studio + id);
    await p.getByRole("link", { name: /Appeal release decision/ }).click();
    await p.getByLabel(/Why should/).fill("Review this credit");
    await click("Submit appeal");
    await p.getByText("Appeal pending").waitFor();
    await p.reload();
    await p.getByText("Appeal pending").waitFor();
    assert.equal(
      await p.evaluate(() => document.documentElement.scrollWidth),
      width,
    );
    await p.close();
    console.log("Verified sample reports, disputes and appeals at", width);
  }
  process.env.CC_API_ORIGIN = origin;
  const p = await browser.newPage();
  p.setDefaultTimeout(9000);
  const click = (name) => p.getByRole("button", { name, exact: true }).click();
  let guest, report, reply, appeal;
  let conflict = true;
  await p.route("**/v1/**", (route) => {
    const req = route.request(),
      key = new URL(req.url()).pathname.slice(4);
    const respond = (json) => route.fulfill({ json });
    if (key === "me/role") return respond({ role: "artist" });
    if (key.startsWith("me/profiles/"))
      return respond({
        role: key.endsWith("artist") ? "artist" : "fan",
        artist_id: id,
        version: 1,
        username: "Ada",
        institution_id: id,
        suspended: false,
      });
    if (key === "me/songs/" + id)
      return respond({
        id,
        version: 1,
        metadata: { title: "Blue" },
        head: 1,
        archived: false,
        published: 1,
        submissions: [],
      });
    if (key === "me/songs/" + id + "/links") return respond([]);
    if (key === "reports/guest") {
      guest = req.postDataJSON();
      return respond({ id, state: "received" });
    }
    if (key === "reports") {
      report = req.postDataJSON();
      return respond({ id, state: "received" });
    }
    if (key === "me/reports/" + id)
      return respond({
        id,
        state: "awaiting",
        category: "credits",
        created_at,
        request: { id: ticket, version: 2, due },
      });
    if (key === "me/moderation/" + ticket + "/responses") {
      reply = req.postDataJSON();
      return route.fulfill({ status: 204 });
    }
    if (key === "me/moderation")
      return respond({
        requests: [],
        items: [
          {
            id: ticket,
            kind: "song",
            target: id,
            category: "credits",
            action: "warn",
            state: "resolved",
            issued: created_at,
            restricted: false,
            appeal_until: due,
          },
        ],
      });
    if (key === "appeals") {
      if (conflict) {
        conflict = false;
        return route.fulfill({ status: 409, json: {} });
      }
      appeal = req.postDataJSON();
      return respond({ id, state: "appealed" });
    }
    if (key === "me/appeals/" + id)
      return respond({
        id,
        decision_id: ticket,
        created_at,
        state: "resolved",
        outcome: "overturn",
      });
    return route.fulfill({ status: 404, json: {} });
  });
  await p.goto(origin + studio + id);
  await click("Report incorrect attribution");
  await p.getByLabel(/Report as a guest/).check();
  await p.getByRole("dialog").getByRole("combobox").selectOption("privacy");
  await p.getByLabel("Explanation").fill("Privacy concern");
  await click("Submit report");
  await p.getByText(/Guest reports have no/).waitFor();
  assert.equal(guest.target, origin + "/songs/" + id);
  assert.equal(guest.kind, "location");
  await click("Close");
  await click("Report incorrect attribution");
  await p.getByLabel("Suggested correction").fill("Fix credit");
  await click("Submit report");
  await p.getByRole("link", { name: /View report status/ }).click();
  await p.getByLabel("Additional information").fill("Private reply");
  await click("Send private reply");
  await p.getByText("Private reply sent.").waitFor();
  assert.deepEqual(report, {
    kind: "credit",
    target: id,
    category: "credits",
    explanation: "Wrong primary artist · Fix credit",
  });
  assert.deepEqual(reply, { version: 2, explanation: "Private reply" });
  await p.goto(origin + root);
  await p.getByText("Appeal decision").click();
  await p.getByLabel(/Why should/).fill("Incorrect decision");
  await click("Submit appeal");
  await p.getByText(/no longer eligible/).waitFor();
  await click("Submit appeal");
  await p.getByText(/Outcome · overturn/).waitFor();
  assert.deepEqual(appeal, {
    source: "moderation",
    decision_id: ticket,
    explanation: "Incorrect decision",
  });
  console.log("Verified private receipt, reply, decision appeal and outcome");
} catch (e) {
  console.error(e);
  process.exitCode = 1;
} finally {
  await browser.close();
  server.close();
  await app.close();
}
