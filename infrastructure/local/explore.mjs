import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { seedSession } from "./studio.mjs";

export async function checkExplore({
  admin,
  origin,
  key,
  browser,
  worker,
  rows,
  institution,
  staff,
}) {
  const [winner, followed, explicit] = rows;
  const target = { kind: "song", id: winner.song };
  const guest = await browser.newContext({
    ignoreHTTPSErrors: true,
    baseURL: origin,
  });
  async function call(
    path,
    ctx = guest,
    method = "GET",
    data,
    status = method === "GET" || method === "PATCH" ? 200 : 204,
  ) {
    const res = await ctx.request.fetch("/v1/" + path, {
      method,
      data,
      headers: { "X-CC-Request": "1" },
    });
    assert.equal(
      res.status(),
      status,
      path + " " + (await res.text()).slice(0, 120),
    );
    if (status === 200) return res.json();
  }
  async function listener(primary = false) {
    const {
      rows: [{ id }],
    } = await admin.query(
      "insert into identity.account(email) values(gen_random_uuid()::text||'@example.test') returning id",
    );
    if (primary)
      await admin.query(
        "insert into profiles.owner(account_id,username,name_key,affiliation) values($1,'Scout','scout',$2)",
        [id, institution],
      );
    const token = randomBytes(32).toString("base64url");
    await seedSession(admin, key, token, id);
    const ctx = await browser.newContext({
      ignoreHTTPSErrors: true,
      baseURL: origin,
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
  const includes = (items, id) => items?.some((x) => x.id === id) ?? false;
  const home = async (path = "explore") => (await call(path)).sections;
  const campus = "institutions/" + institution + "/highlights";
  await call("me/discovery", guest, "GET", undefined, 401);
  const search = "search?q=orbit&type=song&institution=" + institution;
  assert.equal(
    (await call(search + "&genre=1&genre=2&language=42&period=new")).items
      .length,
    4,
  );
  assert.equal((await call(search + "&genre=1&clean=true")).items.length, 2);
  const one = await call(search + "&limit=1");
  const next = await call(
    search + "&limit=1&cursor=" + encodeURIComponent(one.next_cursor),
  );
  assert.notEqual(one.items[0].id, next.items[0].id);
  const sections = await home();
  assert.ok(includes(sections.new_releases, target.id));
  assert.ok(sections.rising.some((a) => a.gain === 2));
  assert.equal((await call("search/suggestions?q=orb")).items.length, 4);
  const editor = await staff("curator", ["editor"]);
  const reviewer = await staff("second-curator", ["editor"]);
  const pick = await editor(
    "discovery-picks",
    {
      ...target,
      reason: "Local spotlight",
      start: new Date(Date.now() - 60000),
      end: new Date(Date.now() + 3600000),
    },
    201,
  );
  assert.ok(!includes((await home()).editors_picks, target.id));
  await reviewer("discovery-picks/" + pick.id);
  await reviewer("discovery-picks/" + pick.id + "/approve", {}, 204);
  assert.ok(includes((await home()).editors_picks, target.id));
  console.log("Filters, pagination, releases and editorial approval passed");
  const fan = await listener(true);
  await call("me/library/follow/artist/" + followed.artist, fan, "PUT");
  const feed = () => call("me/discovery", fan);
  const picks = await feed();
  assert.ok(
    picks.some((a) => a.id === winner.artist && a.reason === "institution"),
    JSON.stringify(picks),
  );
  assert.ok(
    !includes(picks, followed.artist) && !includes(picks, explicit.artist),
  );
  const page = await fan.newPage();
  const button = (name) => page.getByRole("button", { name, exact: true });
  const section = (name) =>
    page
      .locator("section")
      .filter({ has: page.getByRole("heading", { name, exact: true }) });
  const link = (id) => 'a[href^="/songs/' + id + '"]';
  const recommended = await call("me/recommendations", fan);
  assert.ok(recommended.includes(followed.song));
  assert.ok(!recommended.includes(explicit.song));
  await page.goto("/following");
  await page.locator(link(followed.song)).waitFor();
  await page.goto("/explore");
  const releasesFromFollows = section("Releases from your follows");
  await releasesFromFollows.locator(link(followed.song)).waitFor();
  assert.equal(
    await releasesFromFollows.locator(link(explicit.song)).count(),
    0,
  );
  console.log("Followed release discovery passed");
  await section("For you")
    .getByText("chart8", { exact: false })
    .first()
    .waitFor();
  await button("Hide suggestion for chart8").click();
  await button("Undo hiding chart8").waitFor();
  assert.ok(!includes(await feed(), winner.artist));
  await button("Undo hiding chart8").click();
  await button("Hide suggestion for chart8").waitFor();
  assert.ok(includes(await feed(), winner.artist));
  await button("Hide suggestion for chart8").click();
  await button("Undo hiding chart8").waitFor();
  await page.reload();
  page.once("dialog", (d) => d.accept());
  const reset = page.waitForResponse(
    (r) =>
      r.url().endsWith("/v1/me/dismissals") &&
      r.request().method() === "DELETE",
  );
  await button("Restore hidden suggestions").click();
  assert.equal((await reset).status(), 204);
  await button("Hide suggestion for chart8").waitFor();
  assert.ok(includes(await feed(), winner.artist));
  console.log(
    "Following, personalized suggestions, dismissal, undo and reset passed",
  );
  await page.getByRole("searchbox").fill("orbit");
  await page
    .getByRole("region", { name: "Search suggestions" })
    .locator(link(target.id))
    .waitFor();
  const saved = page.waitForResponse(
    (r) =>
      r.url().endsWith("/v1/me/searches") && r.request().method() === "POST",
  );
  // Consume the initial history read before waiting for the first filter.
  await filterResults(() => button("Search").click(), /q=orbit/);
  assert.equal((await saved).status(), 204);
  // Each result set reloads the user's consent before enabling selection tracking.
  async function filterResults(change, pattern) {
    const ready = page.waitForResponse(
      (r) =>
        r.url().endsWith("/v1/me/searches") && r.request().method() === "GET",
    );
    await change();
    await page.waitForURL(pattern);
    assert.equal((await ready).status(), 200);
  }
  await filterResults(() => button("Songs").click(), /type=song/);
  await filterResults(
    () => page.getByLabel("Filter by campus").selectOption(institution),
    /institution=/,
  );
  await filterResults(() => button("Afrobeats").click(), /genre=1/);
  await filterResults(() => button("Clean only").click(), /clean=true/);
  const matches = page.locator(".discoverGrid a.song");
  await matches.first().waitFor();
  assert.equal(await matches.count(), 2);
  const selected = page.waitForResponse((r) =>
    r.url().endsWith("/v1/me/search-selections"),
  );
  await page.locator(".discoverGrid " + link(target.id)).click();
  const selection = await selected;
  assert.equal(selection.status(), 204);
  assert.deepEqual(selection.request().postDataJSON(), target);
  await page.waitForURL("**/songs/" + target.id + "*");
  await page.goto("/explore");
  await call("me/searches", fan, "POST", { query: "nightfall" });
  const [prior] = await call("me/searches", fan);
  await call("me/searches", fan, "POST", { query: "nightfall" });
  const entries = await call("me/searches", fan);
  assert.deepEqual(
    entries.map((row) => row.target),
    ["nightfall", "orbit"],
  );
  await page.reload();
  await button("orbit").waitFor();
  assert.notEqual(entries[0].id, prior.id);
  const removeSearch = button("Remove search nightfall");
  assert.equal(await removeSearch.count(), 1);
  const removal = page.waitForResponse(
    (r) =>
      r.url().endsWith("/me/searches/" + entries[0].id) &&
      r.request().method() === "DELETE",
  );
  await removeSearch.click();
  assert.equal((await removal).status(), 204);
  await removeSearch.waitFor({ state: "detached" });
  assert.deepEqual(await call("me/searches", fan), entries.slice(1));
  await page.reload();
  await button("orbit").waitFor();
  assert.equal(await removeSearch.count(), 0);
  assert.deepEqual(
    (await call("me/searches", fan)).map((row) => row.target),
    ["orbit"],
  );
  await page.reload();
  await button("orbit").waitFor();
  await button("Clear recent").click();
  await button("Clear recent").waitFor({ state: "hidden" });
  assert.deepEqual(await call("me/searches", fan), []);
  console.log(
    "Search suggestions, history, filtering and result navigation passed",
  );
  await call("me/search-selections", fan, "POST", target);
  for (let n = 2; n <= 20; n++) {
    const viewer = await listener();
    await call("me/search-selections", viewer, "POST", target);
    await viewer.close();
    if ([9, 10, 19, 20].includes(n)) {
      assert.equal(includes((await home(campus)).trending, target.id), n >= 10);
      assert.equal(includes((await home()).trending, target.id), n >= 20);
    }
  }
  const savedPath = "me/library?action=save&type=song";
  for (const row of [winner, followed, explicit])
    await call("me/library/save/song/" + row.song, fan, "PUT");
  const original = (await call(savedPath, fan)).items;
  assert.equal(original.length, 3);
  const follows = await call("me/library?action=follow&type=artist", fan);
  await page.goto("/account");
  await page.getByRole("button", { name: /^Saved songs/ }).click();
  await button("Select items").click();
  const boxes = page
    .locator("fieldset")
    .filter({ hasText: "Choose up to 30 items" })
    .getByRole("checkbox");
  await boxes.nth(0).check();
  await boxes.nth(1).check();
  page.once("dialog", (d) => d.dismiss());
  await button("Remove selected (2)").click();
  assert.deepEqual((await call(savedPath, fan)).items, original);
  page.once("dialog", (d) => d.accept());
  const result = page.waitForResponse((r) =>
    r.url().endsWith("/me/library/remove"),
  );
  await button("Remove selected (2)").click();
  assert.equal((await result).status(), 204);
  await page
    .getByText("Removed 2 from Saved songs.", { exact: true })
    .waitFor();
  assert.deepEqual((await call(savedPath, fan)).items, original.slice(2));
  assert.deepEqual(
    await call("me/library?action=follow&type=artist", fan),
    follows,
  );
  console.log(
    "Selected library removal, cancellation and retained items passed",
  );
  await page.goto("/explore");
  const publicPage = await guest.newPage();
  const privateRequests = [];
  publicPage.on("request", (r) => {
    if (new URL(r.url()).pathname.startsWith("/v1/me/"))
      privateRequests.push(r.url());
  });
  await publicPage.goto("/explore");
  await publicPage
    .locator("section")
    .filter({ has: publicPage.getByRole("heading", { name: "Trending" }) })
    .locator(link(target.id))
    .waitFor();
  assert.equal(
    await publicPage.getByRole("heading", { name: "For you" }).count(),
    0,
  );
  assert.deepEqual(privateRequests, []);
  await call("me/preferences", fan, "PATCH", {
    recommendations: false,
    search_history: false,
  });
  assert.ok(!includes((await home()).trending, target.id));
  assert.ok(
    (await feed()).every(
      (item) =>
        !["institution", "genre", "collaboration"].includes(item.reason),
    ),
  );
  const loaded = page.waitForResponse((r) =>
    r.url().endsWith("/v1/me/preferences"),
  );
  await page.reload();
  assert.equal((await (await loaded).json()).recommendations, false);
  assert.deepEqual(await call("me/recommendations", fan), []);
  assert.equal(await releasesFromFollows.count(), 0);
  await page.getByRole("heading", { name: "Explore", exact: true }).waitFor();
  assert.equal(await section("For you").count(), 0);
  await admin.query(
    "update discovery.selection set selected_at=now()-interval '25 hours' where target=$1",
    [target.id],
  );
  await worker();
  assert.equal(
    (
      await admin.query(
        "select actor from discovery.selection where target=$1",
        [target.id],
      )
    ).rowCount,
    0,
  );
  await guest.close();
  await fan.close();
  console.log("Campus and national trends, opt-out and cleanup passed");
}
