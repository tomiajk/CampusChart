import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { seedSession } from "./studio.mjs";

export async function seedPublishedArtist(db) {
  const artist = randomUUID(),
    owner = randomUUID(),
    song = randomUUID();
  const {
    rows: [{ id: campus }],
  } = await db.query(
    "select id from membership.institution where initials='LTU'",
  );
  await db.query("BEGIN");
  try {
    await db.query(
      "insert into identity.account(id,email) values($1,'reports@example.test')",
      [owner],
    );
    await db.query(
      "insert into profiles.owner(account_id,username,name_key,affiliation) values($1,'Report Studio','reportstudio',$2)",
      [owner, campus],
    );
    await db.query(
      "insert into profiles.artist(id,account_id,details) values($1,$2,$3)",
      [artist, owner, { primary_genre: "Soul" }],
    );
    await db.query(
      "insert into membership.period(artist_id,institution_id,starts_at) values($1,$2,now()-interval '40 days')",
      [artist, campus],
    );
    await db.query(
      "insert into music.song(id,artist,request_id) values($1,$2,gen_random_uuid())",
      [song, artist],
    );
    await db.query(
      "insert into music.revision(song,num,metadata) values($1,1,$2)",
      [
        song,
        {
          title: "Signal Lantern",
          release_date: new Date(Date.now() - 31 * 86400000)
            .toISOString()
            .slice(0, 10),
          genres: [1],
          explicit: false,
        },
      ],
    );
    await db.query(
      "insert into music.credit(song,num,position,role,artist,accepted) values($1,1,1,'primary',$2,true)",
      [song, artist],
    );
    await db.query(
      "insert into music.submission(song,num,declaration,state,published_at) values($1,1,'v1','published',now()-interval '31 days')",
      [song],
    );
    await db.query(
      "insert into music.review(submission,reviewer,decision,reason) select id,gen_random_uuid(),'approve','fixture' from music.submission where song=$1",
      [song],
    );
    await db.query("update music.song set published=1 where id=$1", [song]);
    await db.query("COMMIT");
    return { owner, artist, song, campus };
  } catch (e) {
    await db.query("ROLLBACK");
    throw e;
  }
}

export async function checkAnalytics({
  browser,
  origin,
  admin,
  key,
  worker,
  release,
}) {
  const { owner, artist, song, campus } = release;
  async function session(id) {
    const ctx = await browser.newContext({
      baseURL: origin,
      ignoreHTTPSErrors: true,
      userAgent: "CampusCharts Local Listener/1.0",
      acceptDownloads: true,
    });
    const token = randomBytes(32).toString("base64url");
    await seedSession(admin, key, token, id);
    await ctx.addCookies([
      {
        url: origin,
        name: "__Host-cc-access",
        value: token,
        secure: true,
        httpOnly: true,
        sameSite: "Lax",
      },
    ]);
    return ctx;
  }
  const studio = await session(owner);
  const base = "analytics",
    track = "songs/" + song + "/analytics",
    exportsPath = base + "/exports";
  async function api(
    ctx,
    path,
    status = 200,
    data,
    method = data ? "POST" : "GET",
  ) {
    const res = await ctx.request.fetch("/v1/me/" + path, {
      method,
      data,
      headers: { "X-CC-Request": "1" },
    });
    assert.equal(
      res.status(),
      status,
      path + " " + (await res.text()).slice(0, 135),
    );
    if (status === 200 || status === 201) return res.json();
  }
  const report = (path = base, period = "7d") =>
    api(studio, path + "?period=" + period);
  const caps = await studio.request.get("/v1/capabilities");
  const flags = (await caps.json()).capabilities;
  assert.ok(flags.includes("analytics.reports"));
  assert.equal((await report()).current.metrics, null);
  await api(studio, exportsPath, 409, { period: "7d" });
  const fans = [];
  for (let i = 0; i < 10; i++) {
    const id = randomUUID();
    fans.push(id);
    await admin.query("insert into identity.account(id,email) values($1,$2)", [
      id,
      id + "@example.test",
    ]);
    await admin.query(
      "insert into profiles.owner(account_id,username,name_key,affiliation) values($1,$2,$2,$3)",
      [id, "listener" + i, campus],
    );
    const listener = await session(id);
    const view = { action: "view", type: "song", id: song, surface: "search" };
    if (i === 0) {
      await api(listener, base, 404);
      await api(listener, track, 404);
      const page = await listener.newPage();
      await page.goto("/explore?q=Lantern");
      const recorded = page.waitForResponse((r) =>
        r.url().endsWith("/v1/me/activity"),
      );
      await page
        .locator('a[href^="/songs/' + song + '"]')
        .first()
        .click();
      const response = await recorded;
      assert.equal(response.status(), 204);
      assert.deepEqual(response.request().postDataJSON(), view);
      await api(listener, "activity", 204, { ...view, surface: "profile" });
      await api(listener, "activity", 204, {
        action: "share",
        type: "song",
        id: song,
      });
    } else await api(listener, "activity", 204, view);
    for (const path of [
      "follow/artist/" + artist,
      "like/song/" + song,
      "save/song/" + song,
    ])
      await api(listener, "library/" + path, 204, undefined, "PUT");
    await listener.close();
  }
  const daily = await admin.query(
    "select surface,count(*)::int n from analytics.daily where target=$1 and action='view' group by surface",
    [song],
  );
  assert.deepEqual(daily.rows, [{ surface: "search", n: 10 }]);
  const audience = await admin.query(
    "select count(*)::int n from analytics.audience a join engagement.event e on a.event=e.id where e.actor=any($1::uuid[]) and a.institution=$2",
    [fans, campus],
  );
  assert.equal(audience.rows[0].n, 30);
  console.log(
    "Live tracking, referral attribution, distinct views and audience snapshots passed",
  );
  // Reports exclude today. Move only fixture activity into a completed Lagos day.
  await admin.query(
    "insert into analytics.coverage values(now()-interval '60 days',now(),$1)",
    [flags],
  );
  async function complete(ids) {
    await admin.query(
      "update analytics.daily set day=(now() at time zone 'Africa/Lagos')::date-1 where actor=any($1::uuid[])",
      [ids],
    );
    await admin.query(
      "update engagement.event set occurred_at=now()-interval '24 hours' where actor=any($1::uuid[])",
      [ids],
    );
    await admin.query(
      "insert into analytics.affiliation(account,institution,changed_at) select account_id,affiliation,now()-interval '2 days' from profiles.owner where account_id=any($1::uuid[])",
      [ids],
    );
  }
  assert.equal((await report(track)).current.metrics.views, 0);
  await complete(fans.slice(0, 9));
  const restricted = (await report()).current;
  const small = restricted.metrics;
  assert.equal(restricted.unavailable.follower_institutions, "restricted");
  assert.equal(small.views, 9);
  for (const key of ["institutions", "referrals", "follower_institutions"])
    assert.equal(small[key], null, key);
  const privateJob = await api(studio, exportsPath, 201, {
    period: "7d",
    song_id: song,
  });
  const privateCsv = await studio.request.get(
    "/v1/me/" + exportsPath + "/" + privateJob.id + "/download",
  );
  assert.equal(privateCsv.status(), 200);
  const redacted = await privateCsv.text();
  assert.ok(!redacted.includes(campus));
  assert.match(redacted, /current\.metrics\.institutions,[^\n]*,null\r?\n/);
  await complete(fans.slice(9));
  const summary = await report(),
    single = await report(track);
  const artistMetrics = summary.current.metrics,
    m = single.current.metrics;
  assert.equal(artistMetrics.net_followers, 10);
  assert.deepEqual(artistMetrics.follower_institutions, { [campus]: 10 });
  assert.deepEqual(summary.top_by_views, [song]);
  assert.equal(summary.releases[0].song_id, song);
  assert.deepEqual(m.institutions, { [campus]: 10 });
  assert.deepEqual(m.referrals, { search: 10 });
  for (const k of ["viewers", "views", "like", "save", "supporters"])
    assert.equal(m[k], 10, k);
  assert.equal(m.share_intents, 1);
  assert.equal(m.engagement_pct, 100);
  assert.equal(single.previous.metrics.views, 0);
  assert.equal((await report(base, "28d")).series.length, 56);
  assert.equal((await report(base, "12w")).series.length, 24);
  console.log(
    "Artist and song reports, release comparisons and ten-listener privacy threshold passed",
  );
  const page = await studio.newPage();
  page.setDefaultTimeout(45000);
  const outsider = await session(fans[0]);
  for (const item of ["", song]) {
    await page.goto(
      "/account/analytics" +
        (item ? "/" + item : "") +
        "?period=7d&metric=" +
        (item ? "views" : "followers"),
    );
    await page.getByRole("heading", { name: "By campus" }).waitFor();
    if (!item)
      await page.locator(".audienceSplit").getByText("10 · 100.0%").waitFor();
    const pending = page.waitForEvent("download");
    const created = page.waitForResponse((r) =>
      r.url().endsWith("/v1/me/analytics/exports"),
    );
    await page.getByRole("button", { name: "Export CSV" }).click();
    const result = await created;
    assert.equal(result.status(), 201);
    const job = exportsPath + "/" + (await result.json()).id;
    const download = await pending;
    assert.equal(
      download.suggestedFilename(),
      "CampusCharts-" + (item ? "song-" + item : "artist") + "-7d.csv",
    );
    const csv = await readFile(await download.path(), "utf8");
    assert.ok(csv.startsWith("field,start,end_exclusive,value"));
    assert.match(csv, /current\.metrics\.views,[^\n]*,10\r?\n/);
    // Aggregate downloads must not expose listener identity or contact details.
    for (const id of fans) assert.ok(!csv.includes(id));
    assert.doesNotMatch(csv, /@example\.test|listener[0-9]/i);
    const replay = await studio.request.get("/v1/me/" + job + "/download");
    assert.equal(replay.status(), 200);
    // Reports are rebuilt on download so that privacy changes take effect.
    function reportRows(text) {
      const rows = text.split(/\r?\n/);
      const stamps = rows.filter((row) => row.startsWith("generated_at,,,"));
      assert.equal(stamps.length, 1);
      assert.ok(Number.isFinite(Date.parse(stamps[0].split(",")[3])));
      return rows.filter((row) => row !== stamps[0]);
    }
    assert.deepEqual(reportRows(await replay.text()), reportRows(csv));
    assert.equal((await api(studio, job)).status, "ready");
    await api(outsider, job + "/download", 404);
  }
  await admin.query(
    "update analytics.export set created_at=now()-interval '25 hours' where account=$1",
    [owner],
  );
  await worker();
  assert.equal(
    (
      await admin.query("select id from analytics.export where account=$1", [
        owner,
      ])
    ).rowCount,
    0,
  );
  await outsider.close();
  await studio.close();
  console.log(
    "Private dashboards, downloaded CSV contents, access controls and export cleanup passed",
  );
}
