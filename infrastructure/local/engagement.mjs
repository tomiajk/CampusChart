import assert from "node:assert/strict";

export async function checkEngagement({
  page,
  origin,
  audit,
  email = "fan@example.com",
}) {
  const ctx = page.context();
  const {
    rows: [{ song, artist, campus, genre }],
  } = await audit.query(
    "select s.id song,s.artist,a.institution_id campus,s.metadata->'genres'->>0 genre from music.catalogue s join music.artist a on a.id=s.artist",
  );
  const api = origin + "/v1/";
  const headers = { Origin: origin, "X-CC-Request": "1" };
  async function read(path) {
    const res = await page.request.get(api + path);
    assert.equal(res.status(), 200, path);
    return res.json();
  }
  const goto = (path) =>
    page.goto(origin + path, { waitUntil: "domcontentloaded" });
  const button = (name) => page.getByRole("button", { name, exact: true });
  const response = async (method, path, action, status = 204) => {
    const pending = page.waitForResponse(
      (r) => r.request().method() === method && r.url() === api + path,
    );
    await action();
    const r = await pending;
    assert.equal(r.status(), status, path);
    return r.request().postData() ? r.request().postDataJSON() : null;
  };
  async function activity(action, type, id, trigger) {
    const data = await response("POST", "me/activity", trigger);
    assert.equal(data.action, action);
    assert.equal(data.type, type);
    assert.equal(data.id, id);
    return data;
  }
  const visit = (type, id) =>
    activity("view", type, id, () => goto("/" + type + "s/" + id));
  async function change(action, kind, id, before, after, method = "PUT") {
    const path = "me/library/" + action + "/" + kind + "/" + id;
    await response(method, path, () => button(before).click());
    await button(after).waitFor();
  }
  // Keep the user's clipboard untouched and trap every provider navigation.
  await page.addInitScript(() =>
    Object.defineProperty(navigator, "clipboard", {
      value: {
        writeText: async (text) => {
          window.copiedLink = text;
        },
      },
    }),
  );
  const links = await read("songs/" + song + "/links");
  const providers = links.slice(0, 2);
  assert.equal(providers.length, 2);
  for (const l of links)
    await ctx.route(l.url, (route) =>
      route.fulfill({
        contentType: "text/plain",
        body: "Local navigation fixture",
      }),
    );
  async function openLink(l) {
    const popup = page.waitForEvent("popup");
    await page
      .locator('a[href="' + l.url + '"]')
      .first()
      .click();
    const tab = await popup;
    await tab.waitForURL(l.url);
    await tab.close();
  }
  await visit("artist", artist);
  await change("follow", "artist", artist, "Following", "Follow", "DELETE");
  await change("follow", "artist", artist, "Follow", "Following");
  await change("like", "artist", artist, "Like", "Liked");
  await change("favourite", "artist", artist, "Favourite", "Favourited");
  assert.equal((await read("engagement/artist/" + artist)).likes, 1);
  await page
    .getByLabel("Public engagement")
    .filter({ hasText: "1 follower · 1 like" })
    .waitFor();
  await activity("share", "artist", artist, () =>
    button("Copy share link").click(),
  );
  assert.equal(
    await page.evaluate(() => window.copiedLink),
    origin + "/artists/" + artist,
  );
  await visit("song", song);
  await change("like", "song", song, "Like", "Liked");
  await change("save", "song", song, "Save", "Saved");
  await page
    .getByLabel("Public engagement")
    .filter({ hasText: "1 like" })
    .waitFor();
  await change("save", "song", song, "Saved", "Save", "DELETE");
  await change("save", "song", song, "Save", "Saved");
  await page
    .getByLabel("Public engagement")
    .filter({ hasText: "1 like" })
    .waitFor();
  await visit("song", song);
  await button("Liked").waitFor();
  await button("Saved").waitFor();
  for (let i = 0; i < 2; i++)
    await activity("share", "song", song, () =>
      button("Copy share link").click(),
    );
  assert.equal(
    await page.evaluate(() => window.copiedLink),
    origin + "/songs/" + song,
  );
  for (const link of providers) {
    const data = await activity("outbound", "song", song, () => openLink(link));
    assert.equal(data.link_id, link.id);
    assert.ok(!("url" in data));
  }
  // The external destination must open even when the activity service is offline.
  await page.route(api + "me/activity", (route) => route.abort());
  await openLink(providers[0]);
  await page.unroute(api + "me/activity");
  assert.equal((await read("engagement/song/" + song)).likes, 1);
  console.log("Fan controls, share links and outbound navigation passed");
  for (const [kind, id] of [
    ["institution", campus],
    ["genre", genre],
  ]) {
    const path = api + "me/library/follow/" + kind + "/" + id;
    assert.equal((await page.request.put(path, { headers })).status(), 204);
    assert.equal(
      (await read("me/library?action=follow&type=" + kind)).items[0].id,
      id,
    );
    assert.equal((await page.request.delete(path, { headers })).status(), 204);
  }
  await goto("/account");
  // One transient failure must not force the fan to navigate away.
  await page.route("**/v1/me/library?*", (route) =>
    route.fulfill({ status: 503, json: {} }), { times: 1 });
  for (const [label, kind, id] of [
    ["Following", "artist", artist],
    ["Liked artists", "artist", artist],
    ["Favourite artists", "artist", artist],
    ["Liked songs", "song", song],
    ["Saved songs", "song", song],
  ]) {
    await page.getByRole("button", { name: new RegExp("^" + label) }).click();
    if (label === "Following") await button("Retry collection").click();
    await page
      .locator(
        'section[aria-live="polite"] a[href^="/' + kind + "s/" + id + '"]',
      )
      .waitFor();
  }
  const history = (kind) => read("me/history/" + kind);
  const views = await history("view");
  assert.deepEqual(
    views.map((row) => row.target),
    [song, song, artist],
  );
  const opened = await history("outbound");
  assert.deepEqual(
    opened.map((row) => row.provider),
    providers.map((l) => l.provider).reverse(),
  );
  await button("My activity").click();
  await page.getByText("Local Artist", { exact: false }).last().waitFor();
  await page.getByLabel("Activity type").selectOption("outbound");
  await page
    .getByText(" · " + opened[0].provider, { exact: false })
    .first()
    .waitFor();
  console.log("Private library and recent actions passed");
  const privacy = async (paused) => {
    await goto("/account/settings");
    await page.getByText("Privacy", { exact: true }).click();
    for (const label of ["Pause recent views", "Pause music link history"]) {
      const input = page.getByRole("checkbox", { name: label });
      await response("PATCH", "me/preferences", () => input.click(), 200);
      await page
        .locator("label")
        .filter({ has: input })
        .locator(paused ? "input:checked" : "input:not(:checked)")
        .waitFor({ timeout: 5000 });
    }
  };
  await privacy(true);
  await visit("song", song);
  await activity("outbound", "song", song, () => openLink(providers[0]));
  assert.deepEqual(await history("view"), views);
  assert.deepEqual(await history("outbound"), opened);
  await privacy(false);
  await visit("song", song);
  assert.equal((await history("view")).length, 4);
  await goto("/account");
  await button("My activity").click();
  page.on("dialog", (d) => d.accept());
  for (const kind of ["view", "outbound"]) {
    await page.getByLabel("Activity type").selectOption(kind);
    const before = await history(kind);
    const other = kind === "view" ? "outbound" : "view";
    const untouched = await history(other);
    assert.ok(before.length >= 2);
    await response("DELETE", "me/history/" + kind + "/" + before[0].id, () =>
      button("Remove entry").first().click(),
    );
    assert.deepEqual(await history(kind), before.slice(1));
    assert.deepEqual(await history(other), untouched);
    await response("DELETE", "me/history/" + kind, () =>
      button("Clear this history").click(),
    );
    assert.deepEqual(await history(kind), []);
  }
  assert.equal((await read("me/library")).items.length, 5);
  console.log(
    "Single history removal, category isolation and library retention passed",
  );
  const daily = await audit.query(
    "select d.action,d.kind,count(*)::int n from engagement.daily d join identity.account a on a.id=d.actor where a.email=$1 group by d.action,d.kind",
    [email],
  );
  assert.deepEqual(
    daily.rows.map((r) => r.action + "/" + r.kind + "/" + r.n).sort(),
    [
      "outbound/song/1",
      "share/artist/1",
      "share/song/1",
      "view/artist/1",
      "view/song/1",
    ],
  );
  // Analytics distinguishes destinations even when engagement counts one daily open.
  const opens = await audit.query(
    "select d.provider from analytics.daily d join identity.account a on a.id=d.actor where a.email=$2 and d.target=$1 and d.action='outbound'",
    [song, email],
  );
  assert.deepEqual(
    opens.rows.map((r) => r.provider).sort(),
    providers.map((p) => p.provider).sort(),
  );
  console.log("History preferences, clearing and daily deduplication passed");
}

// A mute preserves the follow. Blocking removes it and unblocking must not
// manufacture a replacement follow or expose another account's library.
export async function checkExclusions({ page, origin, browser }) {
  const mine = page.request;
  const root = origin + "/v1/me/library";
  const headers = { Origin: origin, "X-CC-Request": "1" };
  const list = async (action, client = mine) => {
    const response = await client.get(root + "?type=artist&action=" + action);
    assert.equal(response.status(), 200);
    return (await response.json()).items.map((row) => row.id);
  };
  const [artist] = await list("follow");
  assert.ok(artist);
  const change = async (action, method = "PUT", status = 204) => {
    const r = await mine.fetch(root + "/" + action + "/artist/" + artist, {
      method,
      headers,
    });
    assert.equal(r.status(), status, action);
  };
  const anonymous = await browser.newContext({ ignoreHTTPSErrors: true });
  try {
    assert.equal((await anonymous.request.get(root)).status(), 401);
  } finally {
    await anonymous.close();
  }
  await change("mute");
  assert.deepEqual(await list("mute"), [artist]);
  assert.deepEqual(await list("follow"), [artist]);
  await change("mute", "DELETE");
  await change("block");
  assert.deepEqual(await list("block"), [artist]);
  assert.deepEqual(await list("follow"), []);
  await change("follow", "PUT", 403);
  await change("block", "DELETE");
  assert.deepEqual(await list("follow"), []);
  await change("follow");
  assert.deepEqual(await list("follow"), [artist]);
  console.log("Fan mute, block, isolation and explicit refollow passed");
}
