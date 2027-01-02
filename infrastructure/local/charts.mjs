import { checkExplore } from "./explore.mjs";
import { checkBadges } from "./badges.mjs";
import assert from "node:assert/strict";
import { randomUUID, randomBytes } from "node:crypto";
import { seedReviewer } from "./studio.mjs";

// Historical source observations only, never generated scores or placements.
async function seed(admin, initials) {
  const {
    rows: [{ id: institution }],
  } = await admin.query(
    "select id from membership.institution where initials=$1",
    [initials],
  );
  await admin.query(`UPDATE ranking.coverage SET since='2026-01-01';
INSERT INTO charts.activation VALUES('ng-v1',gen_random_uuid(),'local historical fixture',gen_random_uuid(),'2026-01-01')`);
  const rows = [];
  for (const n of [8, 7, 6, 4]) {
    const artist = randomUUID(),
      song = randomUUID(),
      owner = randomUUID();
    rows.push({ artist, song, n });
    await admin.query("BEGIN");
    try {
      await admin.query(
        "insert into identity.account(id,email) values($1,$2)",
        [owner, "chart" + n + "@example.test"],
      );
      await admin.query(
        "insert into profiles.owner(account_id,username,name_key) values($1,$2,$2)",
        [owner, "chart" + n],
      );
      await admin.query(
        "insert into profiles.artist(id,account_id,details) values($1,$2,'{}')",
        [artist, owner],
      );
      await admin.query(
        "insert into membership.period(artist_id,institution_id,starts_at) values($1,$2,'2026-01-06')",
        [artist, institution],
      );
      await admin.query(
        "insert into music.song(id,artist,request_id) values($1,$2,gen_random_uuid())",
        [song, artist],
      );
      await admin.query(
        "insert into music.revision(song,num,metadata) values($1,1,$2)",
        [
          song,
          {
            title: "Orbit " + n,
            genres: [n === 7 ? 2 : 1],
            languages: [42],
            explicit: n === 6,
            release_date: new Date().toISOString().slice(0, 10),
          },
        ],
      );
      await admin.query(
        "insert into music.credit(song,num,position,role,artist,accepted) values($1,1,1,'primary',$2,true)",
        [song, artist],
      );
      await admin.query(
        "insert into music.submission(song,num,declaration,state,published_at) values($1,1,'v1','published','2026-01-06')",
        [song],
      );
      await admin.query(
        "insert into music.review(submission,reviewer,decision,reason,decided_at) select id,gen_random_uuid(),'approve','fixture','2026-01-06' from music.submission where song=$1",
        [song],
      );
      await admin.query("update music.song set published=1 where id=$1", [
        song,
      ]);
      const { rows: fans } = await admin.query(
        "insert into identity.account(email) select gen_random_uuid()::text||'@example.test' from generate_series(1,$1::int) returning id",
        [n],
      );
      const ids = fans.map((f) => f.id);
      await admin.query(
        `insert into engagement.event(actor,action,kind,target,active,artist,eligible,occurred_at)
 select id,'like','song',$2,true,$3,true,'2026-01-07' from unnest($1::uuid[]) id`,
        [ids, song, artist],
      );
      await admin.query(
        "update ranking.status set effective_at='2026-01-06' where subject=any($1::uuid[])",
        [[...ids, owner, artist, song]],
      );
      await admin.query("COMMIT");
    } catch (e) {
      await admin.query("ROLLBACK");
      throw e;
    }
  }
  return { rows, institution };
}
export async function checkCharts({
  browser,
  origin,
  admin,
  key,
  worker,
  lifecycleInbox,
  verified = false,
}) {
  const { rows, institution } = await seed(admin, verified ? "UNILAG" : "LTU");
  async function staff(name, roles) {
    const token = randomBytes(32).toString("base64url");
    await seedReviewer(admin, key, token, name, roles);
    const ctx = await browser.newContext({ ignoreHTTPSErrors: true });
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
    async function call(path, data, status = 200) {
      const res = await ctx.request.fetch(origin + "/v1/staff/" + path, {
        method: data ? "POST" : "GET",
        data,
        headers: {
          Origin: origin,
          "X-CC-Request": "1",
          "X-CC-Reason": "local-chart",
        },
      });
      assert.equal(
        res.status(),
        status,
        path + " " + (await res.text()).slice(0, 250),
      );
      if (status !== 204) return res.json();
    }
    await call("session", {}, 204);
    return call;
  }
  const author = await staff("preparer", ["integrity", "publisher"]);
  const review = await staff("publisher", ["publisher"]);
  const period = { cadence: "weekly", start: "2026-01-05" };
  const job = await author(
    "ranking-runs",
    { ...period, request_id: randomUUID() },
    202,
  );
  await worker();
  const run = "ranking-runs/" + job.id + "?kind=song";
  const result = await author(run);
  assert.deepEqual(
    result.items.map((r) => [
      r.id,
      r.supporters,
      r.points,
      r.candidate_position,
    ]),
    rows.slice(0, 3).map(({ song, n }, i) => [song, n, n * 3, i + 1]),
  );
  const excluded = await author(run + "&excluded=true");
  assert.deepEqual(
    excluded.items.map((r) => [r.id, r.exclusion]),
    [[rows[3].song, "insufficient_support"]],
  );
  console.log("Ranking and eligibility passed");
  const ctx = await browser.newContext({ ignoreHTTPSErrors: true });
  const page = await ctx.newPage();
  async function read(path, status = 200) {
    const res = await ctx.request.get(origin + "/v1/" + path);
    assert.equal(res.status(), status, path);
    if (status === 200) return res.json();
  }
  for (const kind of ["song", "artist"]) {
    const proposal = await author("editions", {
      ...period,
      kind,
      ...(kind === "artist" ? { institution } : {}),
    });
    const path = "editions/" + proposal.id;
    await read(path, 404);
    const inspected = await review(path);
    assert.equal(inspected.checksum, proposal.checksum);
    const body = { checksum: proposal.checksum };
    await author(path + "/publish", body, 403);
    await review(path + "/publish", { checksum: "stale" }, 409);
    await review(path + "/publish", body, 201);
    await review(path + "/publish", body, 200);
    const published = await read(path);
    assert.deepEqual(
      published.entries.map((r) => [r.id, r.position]),
      rows.slice(0, 3).map((r, i) => [r[kind], i + 1]),
    );
    const archive = await read("charts/" + proposal.series + "/editions");
    assert.equal(archive.items[0].id, proposal.id);
    console.log(kind + " edition passed");
  }
  if (verified) {
    // Recompute from a newly excluded observation. The original public
    // edition remains authoritative until independent review succeeds.
    const song = (await read("charts")).items.find(
      (item) => item.kind === "song",
    );
    const path = "editions/" + song.id;
    const before = await read(path);
    const subject = rows[2].song;
    const {
      rows: [event],
    } = await admin.query(
      "select min(id)::text id from engagement.event where target=$1 and active and eligible",
      [subject],
    );
    await author(
      "ranking-decisions",
      {
        kind: "event",
        subject: event.id,
        state: "ineligible",
        evidence: "Duplicate support confirmed",
        previous: 0,
      },
      201,
    );
    const reason = "Duplicate support excluded";
    const correction = await author("editions", {
      ...period,
      kind: "song",
      previous: song.id,
      reason,
    });
    assert.equal((await read(path)).edition.number, 1);
    const inspected = await review("editions/" + correction.id);
    const publish = "editions/" + correction.id + "/publish";
    const body = { checksum: inspected.checksum };
    await author(publish, body, 403);
    await review(publish, body, 201);
    await review(publish, body, 200);
    const after = await read(path);
    assert.equal(after.edition.number, 2);
    assert.equal(after.edition.reason, reason);
    assert.equal(after.edition.id, song.id);
    const units = (chart) =>
      chart.entries.find((e) => e.id === subject)?.units ?? 0;
    assert.ok(units(after) < units(before));
    const archive = await read("charts/" + song.series + "/editions");
    assert.equal(archive.items.length, 1);
    assert.equal(archive.items[0].number, 2);
    console.log("Independent correction and single archive entry passed");
  }
  const latest = await read("charts");
  assert.equal(latest.items.length, 2);
  await page.goto(origin + "/");
  for (const item of latest.items) {
    await page
      .getByRole("button", {
        name: item.kind === "song" ? "Songs" : "Artists",
        exact: true,
      })
      .click();
    if (item.institution) {
      await page.getByRole("button", {name:"Filters",exact:true}).click();
      const dialog = page.getByRole("dialog", {name:"Chart filters"});
      assert.equal(await dialog.getByText("All campuses").count(),0);
      await dialog.locator(".choices").first().getByRole("button").nth(1).click();
      await dialog.getByText("Apply filters").click();
    }
    await page
      .locator('a[href="/editions/' + item.id + '"]')
      .first()
      .click();
    await page.locator(".board").waitFor();
    const board = await page.locator(".board").innerText();
    const prefix = item.kind === "song" ? "Orbit " : "@chart";
    assert.deepEqual(
      board.split("\n").filter((line) => line.startsWith(prefix)),
      [8, 7, 6].map((n) => prefix + n),
    );
    await page.getByRole("button", { name: /^Chart history/ }).click();
    const dialog = page.getByRole("dialog", { name: "Chart history" });
    await dialog.getByRole("button", { name: /Latest/ }).waitFor();
    await dialog.getByRole("button", { name: "Close" }).click();
    await page.getByText("← Latest charts").click();
    await page
      .getByRole("heading", { name: "Latest charts", exact: true })
      .waitFor();
  }
  await ctx.close();
  console.log("Chart browsing passed");
  if (lifecycleInbox) {
    const { checkLifecycle } = await import("./lifecycle.mjs");
    return checkLifecycle({
      admin,
      origin,
      key,
      browser,
      worker,
      rows,
      editions: latest.items,
      inbox: lifecycleInbox,
    });
  }
  if (verified) return { rows, institution };
  await checkBadges({ admin, origin, key, browser, worker, rows, institution });
  await checkExplore({
    staff,
    admin,
    origin,
    key,
    browser,
    worker,
    rows,
    institution,
  });
}
