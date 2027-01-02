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
const inbox = "/account/notifications";
try {
  for (const width of [320, 390, 1280]) {
    const p = await browser.newPage({ viewport: { width, height: 840 } });
    p.setDefaultTimeout(12000);
    const button = (name) =>
      p.getByRole("button", { name, exact: typeof name === "string" });
    const link = (name) =>
      p.getByRole("link", { name, exact: typeof name === "string" });
    const fits = async () =>
      assert.equal(
        await p.evaluate(() => document.documentElement.scrollWidth),
        width,
      );
    await p.goto(origin);
    assert.equal(await p.locator(".noticeBell").count(), 0);
    await p.evaluate(() => {
      localStorage.setItem(
        "cc.preview.0.artist",
        JSON.stringify({ follow: true }),
      );
      localStorage.setItem(
        "cc.preview.account",
        JSON.stringify({
          name: "Ada",
          genre: "",
          campus: "OAU",
          role: "fan",
          bio: "",
          google: false,
          active: true,
          email: "ada@example.com",
        }),
      );
    });
    await p.reload();
    await link("Notifications, 3 unread").click();
    await p.getByText("New music from Kayo", { exact: true }).waitFor();
    await fits();
    if (process.env.CC_SCREEN)
      await p.screenshot({
        path: ".next/notices-" + width + ".png",
        fullPage: true,
      });
    await button(/Mark as read · The weekly/).click();
    await link("Notifications, 2 unread").waitFor();
    await p.reload();
    await button(/Mark as unread · The weekly/).click();
    await button(/Unread 3/).click();
    await button("Mark all as read").click();
    await p.getByText("You’re all caught up").waitFor();
    await link("Notifications").waitFor();
    await button("View all").click();
    await link("Notification preferences").click();
    const toggle = p.getByRole("switch", { name: /Weekly charts/ });
    await toggle.uncheck();
    if (process.env.CC_SCREEN)
      await p.screenshot({
        path: ".next/preferences-" + width + ".png",
        fullPage: true,
      });
    await p.reload();
    await toggle.waitFor();
    assert(!(await toggle.isChecked()));
    await fits();
    await button("Preview sample alerts").click();
    assert.equal(await button(/Weekly charts/).count(), 0);
    await button(/Campus charts/).click();
    await p.getByText("The weekly chart is out").waitFor();
    await link("Notifications, 1 unread").waitFor();
    await p.locator(".fresh .noticeOpen").first().click();
    await p.waitForURL(
      (url) =>
        url.pathname === "/" &&
        url.searchParams.get("campus") === "OAU" &&
        url.searchParams.get("tab") === "songs",
    );
    await link("Account").click();
    await button("Artist").click();
    await link("Notifications, 3 unread").click();
    await link("Notification preferences").click();
    assert(await p.getByRole("switch", { name: /Weekly charts/ }).isChecked());
    await button("Preview sample alerts").click();
    await button(/Submissions/).click();
    await p
      .locator(".noticeOpen")
      .filter({ hasText: "Release published" })
      .click();
    await p.getByRole("heading", { name: "After Hours" }).waitFor();
    await link("Account").click();
    await button("Fan").click();
    await link("Notifications").click();
    await button(/Unread 0/).click();
    await p.getByText("No unread notifications.").waitFor();
    console.log("Verified sample notifications at", width);
    await p.close();
  }
  process.env.CC_API_ORIGIN = origin;
  const p = await browser.newPage();
  p.setDefaultTimeout(12000);
  const id = "00000000-0000-4000-8000-000000000011";
  const cutoff = "9007199254740993";
  let accountMarked=false;
  let marked = false,
    conflict = true,
    patched = false;
  const notice = {
    id: cutoff,
    role: "fan",
    topic: "charts",
    title: "Local edition",
    body: "Open this edition",
    created_at: "2026-12-10T12:00:00Z",
    read_at: null,
  };
  await p.route("**/v1/**", async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const path = url.pathname.slice(4);
    const respond = (json, status = 200) => route.fulfill({ json, status });
    if (req.method() !== "GET")
      assert.equal(req.headers()["x-cc-request"], "1");
    if (path === "me/role") return respond({ role: "fan" });
    if (path === "me/profiles/fan")
      return respond({
        role: "fan",
        version: 1,
        username: "Ada",
        suspended: false,
        institution_id: id,
      });
    if (path === "me/notifications/unread-count")
      return respond({ unread: marked ? 0 : 2, account_unread: accountMarked?0:1 });
    if (path === "me/notifications") {
      if (url.searchParams.get("role") === "account")
        return respond({
          items: [
            {
              ...notice,
              role: "account", id:"8", read_at:accountMarked?notice.created_at:null,
              title: "Security alert",
              topic: "security",
            },
          ],
          through: "8",
          next_cursor: "",
        });
      if (url.searchParams.has("cursor"))
        return respond({
          items: [{ ...notice, title: "Older edition", id: "7" }],
          through: "9007199254740999",
          next_cursor: "",
        });
      return respond({
        items: [{ ...notice, read_at: marked ? notice.created_at : null }],
        through: cutoff,
        next_cursor: marked ? "" : "7",
      });
    }
    if (path === "me/notifications/read-all") {
      if(req.postDataJSON().role==="account"){
        assert.equal(req.postDataJSON().through,"8");
        accountMarked=true;
        return route.fulfill({status:204});
      }
      assert.deepEqual(req.postDataJSON(), { role: "fan", through: cutoff });
      marked = true;
      return route.fulfill({ status: 204 });
    }
    if (path === "me/notifications/" + cutoff + "/open") {
      assert.equal(url.searchParams.get("role"), "fan");
      return respond({ available: false, id: null, type: "inbox" });
    }
    if (path === "me/notification-preferences") {
      if (req.method() === "GET")
        return respond({ version: conflict ? 1 : 2, inbox: {} });
      if (conflict) {
        conflict = false;
        return respond({}, 409);
      }
      assert.deepEqual(req.postDataJSON(), {
        version: 2,
        inbox: { "fan.awards": false },
      });
      patched = true;
      return respond({ version: 3, inbox: { "fan.awards": false } });
    }
    return respond({}, 404);
  });
  await p.goto(origin + inbox);
  await p.getByText("Load older notifications").click();
  await p.getByText("Older edition").waitFor();
  await p.getByText("Mark all as read").click();
  await p.getByRole("button", { name: /Mark as unread · Local/ }).waitFor();
  assert(marked);
  await p.getByText("Local edition", { exact: true }).click();
  await p.getByText(/no longer available/).waitFor();
  assert(accountMarked);
  assert.equal(await p.locator(".switchInbox").count(),0);
  await p.getByText("Security alert").waitFor();
  await p.getByRole("link", { name: "Notification preferences" }).click();
  const award = p.getByRole("switch", { name: /Achievements/ });
  await award.click();
  await p.getByText(/Settings changed elsewhere/).waitFor();
  await award.click();
  await p.waitForFunction(
    () =>
      document.querySelectorAll("input[role=switch]:not(:checked):enabled")
        .length === 1,
  );
  assert(patched);
  console.log(
    "Verified configured inbox cutoff, account separation, stale links and preference conflicts",
  );
} catch (e) {
  console.error(e);
  process.exitCode = 1;
} finally {
  await browser.close();
  server.close();
  await app.close();
}
