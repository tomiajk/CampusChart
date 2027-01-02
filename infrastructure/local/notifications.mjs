import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { seedSession } from "./studio.mjs";

const recipient = "notices@example.test";
// Local HTTPS only. Retain keys for duplicate detection, never message bodies.
export function notificationSink(token, test) {
  const accepted = new Map(),
    attempts = [];
  return {
    token,
    attempts,
    accepted,
    async receive(req, res) {
      if (
        req.method !== "POST" ||
        req.headers.authorization !== "Bearer " + token
      )
        return res.writeHead(403).end();
      try {
        let raw = "";
        for await (const chunk of req) raw += chunk;
        const payload = JSON.parse(raw);
        const id = req.headers["idempotency-key"];
        if (
          !id ||
          !payload.target ||
          payload.event !== "notification_v1" ||
          payload.path !== "/me/notifications" ||
          Object.keys(payload).length !== 3
        )
          return res.writeHead(400).end();
        if (test && payload.target === recipient) {
          attempts.push(id);
          if (attempts.length === 1) return res.writeHead(503).end();
        }
        if (!accepted.has(id)) accepted.set(id, randomUUID());
        res.writeHead(202, { "X-Message-ID": accepted.get(id) }).end();
      } catch {
        res.writeHead(400).end();
      }
    },
  };
}
export async function checkNotifications({
  browser,
  origin,
  admin,
  key,
  worker,
  mail,
}) {
  const {
    rows: [{ id }],
  } = await admin.query(
    "INSERT INTO identity.account(email) VALUES($1) RETURNING id",
    [recipient],
  );
  const artist = randomUUID(),
    owner = randomUUID();
  await admin.query(
    "insert into identity.account(id,email) values($1,'notice-artist@example.test')",
    [owner],
  );
  await admin.query(
    "insert into profiles.owner(account_id,username,name_key) values($1,'Signal','signal')",
    [owner],
  );
  await admin.query(
    "insert into profiles.artist(id,account_id,details) values($1,$2,'{}')",
    [artist, owner],
  );
  await admin.query(
    "insert into membership.period(artist_id,institution_id) select $1,id from membership.institution where initials='LTU'",
    [artist],
  );
  await admin.query(
    "INSERT INTO profiles.owner(account_id,username,name_key) VALUES($1,'Listener','listener')",
    [id],
  );
  async function session() {
    const token = randomBytes(32).toString("base64url");
    await seedSession(admin, key, token, id);
    const ctx = await browser.newContext({
      baseURL: origin,
      ignoreHTTPSErrors: true,
      userAgent: "CampusCharts Local Fan Fixture/1.0",
    });
    await ctx.addCookies([
      {
        url: origin,
        name: "__Host-cc-access",
        value: token,
        httpOnly: true,
        secure: true,
        sameSite: "Lax",
      },
    ]);
    return ctx;
  }
  const device = await session(),
    other = await session();
  const root = "notifications",
    prefs = "notification-preferences";
  async function api(path, method = "GET", data, status = 200) {
    const res = await other.request.fetch("/v1/me/" + path, {
      method,
      data,
      headers: { "X-CC-Request": "1" },
    });
    assert.equal(res.status(), status, path);
    if (status === 200) return res.json();
  }
  async function release(title) {
    const song = randomUUID();
    await admin.query("BEGIN");
    try {
      await admin.query(
        "insert into music.song(id,artist,request_id) values($1,$2,gen_random_uuid())",
        [song, artist],
      );
      await admin.query(
        "insert into music.revision(song,num,metadata) values($1,1,$2)",
        [
          song,
          {
            title,
            genres: [1],
            explicit: false,
            release_date: new Date().toISOString().slice(0, 10),
          },
        ],
      );
      await admin.query(
        "insert into music.credit(song,num,position,role,artist,accepted) values($1,1,1,'primary',$2,true)",
        [song, artist],
      );
      await admin.query(
        "insert into music.submission(song,num,declaration,state,published_at) values($1,1,'v1','published',now())",
        [song],
      );
      await admin.query(
        "insert into music.review(submission,reviewer,decision,reason) select id,gen_random_uuid(),'approve','fixture' from music.submission where song=$1",
        [song],
      );
      await admin.query("update music.song set published=1 where id=$1", [
        song,
      ]);
      await admin.query("COMMIT");
      return song;
    } catch (e) {
      await admin.query("ROLLBACK");
      throw e;
    }
  }
  const list = () => api(root + "?role=fan");
  const counts = () => api(root + "/unread-count?role=fan");
  const releases = async () =>
    (await list()).items.filter((n) => n.topic === "releases");
  await api(root + "?role=artist", "GET", undefined, 403);
  await api("library/follow/artist/" + artist, "PUT", undefined, 204);
  const settings = await api(prefs);
  const patch = {
    version: settings.version,
    digest: "weekly",
    quiet_start: 0,
    quiet_end: 0,
    email: { "fan.releases": true },
  };
  await api(prefs, "PATCH", patch);
  await api(prefs, "PATCH", patch, 409);
  await admin.query(
    "insert into identity.activity(account_id,event,request_id) values($1,'new_device','notice-device')",
    [id],
  );
  const song = await release("Night Transit");
  await worker();
  await worker();
  if (
    !process.argv.includes("--notifications-only") &&
    !process.argv.includes("--charts-only")
  ) {
    const { rows } = await admin.query(
      "select distinct topic from notifications.notice n join identity.account a on a.id=n.account where a.email='artist@example.com' and n.role='artist' and visible",
    );
    for (const topic of ["submissions", "charts", "awards", "corrections"])
      assert.ok(
        rows.some((r) => r.topic === topic),
        "Missing artist topic " + topic,
      );
    console.log("Studio, chart, award and correction notifications passed");
  }
  const [notice] = await releases();
  assert.equal((await releases()).length, 1);
  const before = await counts();
  assert.ok(before.unread >= 2);
  assert.equal(before.account_unread, 1);
  assert.equal(
    before.unread,
    (await list()).items.filter((n) => !n.read_at).length,
  );
  assert.ok((await list()).items.some((n) => n.topic === "awards"));
  console.log(
    "Notification generation, award, release and role isolation passed",
  );
  // Advance only the test job through the grouping and retry windows.
  const job = async () =>
    (
      await admin.query(
        "select state,attempts,provider_ref,available_at>now() pending from notifications.mail where notice=$1",
        [notice.id],
      )
    ).rows[0];
  const due = () =>
    admin.query(
      "update notifications.mail set available_at=now() where notice=$1 and state='queued'",
      [notice.id],
    );
  // Check the actual scheduled job before fast-forwarding the local queue.
  const { rows: [schedule] } = await admin.query(
    "select bundle, to_char(available_at at time zone 'Africa/Lagos', 'ID HH24:MI') slot from notifications.mail where notice=$1",
    [notice.id],
  );
  assert.ok(schedule.bundle.startsWith(id + ":digest:"));
  assert.equal(schedule.slot, "1 18:00");
  assert.equal((await job()).pending, true);
  await due();
  await worker();
  assert.equal((await job()).state, "queued");
  assert.equal((await job()).pending, true);
  await due();
  await worker();
  await worker();
  assert.equal(mail.attempts.length, 2);
  assert.equal(mail.attempts[0], mail.attempts[1]);
  const sent = await job();
  assert.equal(sent.state, "sent");
  assert.equal(sent.provider_ref, mail.accepted.get(mail.attempts[0]));
  console.log("HTTPS notification delivery and idempotent retry passed");
  const page = await device.newPage();
  page.setDefaultTimeout(45000);
  const url = "/account/notifications";
  const button = (name) => page.getByRole("button", { name });
  async function change(path, action, status = 204) {
    const pending = page.waitForResponse(
      (r) =>
        r.url().includes("/v1/me/" + path) && r.request().method() !== "GET",
    );
    await action();
    assert.equal((await pending).status(), status);
  }
  const stream = "**/me/notifications/events?role=fan";
  await page.route(stream, (route) => route.abort(), { times: 1 });
  const fallback = page.waitForResponse((r) =>
    r.url().endsWith("/unread-count?role=fan"),
  );
  await page.goto(url);
  assert.equal((await fallback).status(), 200);
  await button(new RegExp("^Unread " + (before.unread+before.account_unread) + "$")).waitFor();
  // A second signed-in device changes the same notice while this inbox stays open.
  for (const read of [true, false]) {
    await api(root + "/" + notice.id, "PATCH", { role: "fan", read }, 204);
    const snapshot = page.waitForResponse(stream);
    if (!read)
      await page.evaluate(() => window.dispatchEvent(new Event("online")));
    assert.match(
      (await snapshot).headers()["content-type"],
      /text\/event-stream/,
    );
    await button(
      new RegExp("^Unread " + (before.unread + before.account_unread - Number(read)) + "$"),
    ).waitFor();
    await button(
      new RegExp("^Mark as " + (read ? "unread" : "read") + " · New music"),
    ).waitFor();
  }
  console.log("SSE reconnect, fallback and second-device inbox changes passed");
  for (const read of [true, false]) {
    await change(root + "/" + notice.id, () =>
      button(
        new RegExp("^Mark as " + (read ? "read" : "unread") + " · New music"),
      ).click(),
    );
    await button(
      new RegExp("^Unread " + (before.unread + before.account_unread - Number(read)) + "$"),
    ).waitFor();
    assert.equal((await counts()).unread, before.unread - Number(read));
    assert.equal(Boolean((await releases())[0].read_at), read);
  }
  await page
    .locator(".noticeOpen")
    .filter({ hasText: "New music" })
    .first()
    .click();
  await page.waitForURL("**/songs/" + song);
  await page
    .getByRole("heading", { name: /Transit/i })
    .first()
    .waitFor();
  assert.equal((await counts()).unread, before.unread - 1);
  await page.goto(url);
  assert.equal(await page.locator(".switchInbox").count(), 0);
  await page
    .locator(".noticeOpen")
    .filter({ hasText: "Account security" })
    .waitFor();
  const replies = ["account","fan"].map(role=>page.waitForResponse(r=>r.url().endsWith("/read-all") && r.request().postDataJSON().role===role));
  await button("Mark all as read").click();
  for(const reply of await Promise.all(replies)) assert.equal(reply.status(),204);
  assert.deepEqual(await counts(), {unread:0, account_unread:0});
  await api(
    root + "/" + notice.id,
    "PATCH",
    { role: "fan", archived: true },
    204,
  );
  assert.equal((await releases()).length, 0);
  assert.ok(
    (await api(root + "?role=fan&archived=true")).items.some(
      (n) => n.id === notice.id,
    ),
  );
  console.log(
    "Inbox, cross-session counts, opening, read-all and archive passed",
  );
  await page.goto(url + "/preferences");
  const toggle = page.getByRole("switch", { name: /New music/ });
  for (const enabled of [false, true]) {
    await change(prefs, () => toggle.click(), 200);
    assert.equal((await api(prefs)).inbox["fan.releases"], enabled);
    await page.reload();
    await page
      .getByRole("switch", { name: /New music/, checked: enabled })
      .waitFor();
    await release(enabled ? "Morning Transit" : "Silent Transit");
    await worker();
    assert.equal((await releases()).length, Number(enabled));
  }
  await worker();
  assert.equal((await releases()).length, 1);
  await page.goto(url);
  await page.locator(".noticeOpen").first().waitFor();
  await device.clearCookies();
  const denied = page.waitForResponse(
    (r) => r.url().includes("/unread-count?role=fan") && r.status() === 401,
  );
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await denied;
  await page.locator(".noticeOpen").first().waitFor({ state: "detached" });
  console.log("Expired session clears the open inbox");
  await device.close();
  await other.close();
  console.log(
    "Notification preferences, stale versions and future-only opt-in passed",
  );
}
