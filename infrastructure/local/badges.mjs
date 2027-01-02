import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { profileFixture } from "./profile-fixture.mjs";
import { seedSession } from "./studio.mjs";

// Match TestAwardReplay. Model future weeks without changing sealed rule dates.
async function series(db, kind, subjects, institution) {
  const id = randomUUID(),
    preparer = randomUUID(),
    reviewer = randomUUID();
  await db.query(
    "insert into charts.series(id,kind,cadence,institution) values($1,$2,'weekly',$3)",
    [id, kind, kind === "song" ? institution : null],
  );
  return async (week, previous = null) => {
    const revision = randomUUID(),
      edition = previous ?? revision;
    await db.query("BEGIN");
    try {
      await db.query(
        `insert into charts.proposal(id,series,starts_at,ends_at,version,preparer,checksum,candidates,previous,reason)
 select $1,$2,start,start+interval '168 hours','ng-v1',$3,$1::uuid::text,'[]',$4,case when $4::uuid is null then '' else 'Corrected podium' end
 from (select (date_trunc('week',now() at time zone 'Africa/Lagos')+$5::int*interval '7 days') at time zone 'Africa/Lagos' as start) w`,
        [revision, id, preparer, previous, week],
      );
      if (!previous)
        await db.query(
          "insert into charts.edition select id,series,starts_at from charts.proposal where id=$1",
          [revision],
        );
      await db.query(
        "insert into charts.revision(id,edition,number,reviewer) values($1,$2,$3,$4)",
        [revision, edition, previous ? 2 : 1, reviewer],
      );
      await db.query(
        `insert into charts.placement select $1,pos,subject,(4-pos)*60,array[$3::uuid] from unnest($2::uuid[]) with ordinality as t(subject,pos)`,
        [revision, previous ? [...subjects].reverse() : subjects, institution],
      );
      await db.query("insert into charts.event(revision,kind) values($1,$2)", [
        revision,
        previous ? "EditionCorrected" : "EditionPublished",
      ]);
      await db.query("COMMIT");
      return edition;
    } catch (e) {
      await db.query("ROLLBACK");
      throw e;
    }
  };
}
export async function checkBadges({
  admin,
  origin,
  key,
  browser,
  worker,
  rows,
  institution,
  artistEmail = "artist@example.com",
  fanEmail = "fan@example.com",
  verified = false,
}) {
  async function context(id, userAgent) {
    const ctx = await browser.newContext({
      baseURL: origin,
      ignoreHTTPSErrors: true,
      userAgent,
    });
    if (id) {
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
    }
    return ctx;
  }
  const guest = await context();
  async function read(path, ctx = guest) {
    const res = await ctx.request.get("/v1/" + path);
    assert.equal(res.status(), 200, path);
    return res.json();
  }
  assert.equal((await read("badges")).length, 70);
  assert.equal((await guest.request.get("/v1/me/badges")).status(), 401);
  const {
    rows: [local],
  } = await admin.query(
    "select s.id song,s.artist,a.account_id owner,s.metadata->>'version_type' version from music.catalogue s join music.artist a on a.id=s.artist join identity.account u on a.account_id=u.id where u.email=$1",
    [artistEmail],
  );
  if (!process.argv.includes("--charts-only"))
    assert.ok(local, "Expected the onboarded artist's public release");
  const podium = local ? [local, ...rows.slice(0, 2)] : rows.slice(0, 3);
  const artistPath = "artists/" + podium[0].artist + "/badges";
  const songPath = "songs/" + podium[0].song + "/badges";
  await worker();
  assert.equal((await read("songs/" + rows[0].song + "/badges")).total, 0);
  const artists = await series(
    admin,
    "artist",
    podium.map((i) => i.artist),
    institution,
  );
  const songs = await series(
    admin,
    "song",
    podium.map((i) => i.song),
    institution,
  );
  await artists(1);
  await artists(2);
  await songs(1);
  await worker();
  const triple = "artist.weekly.triple_champion";
  const count = (data, code) =>
    data.items.filter((a) => a.code === code).length;
  assert.equal(count(await read(artistPath), triple), 0);
  const third = await artists(3);
  await worker();
  const first = await read(artistPath);
  assert.equal(count(first, triple), 1);
  assert.equal(count(first, "artist.weekly.gold"), 3);
  for (const [i, metal] of ["gold", "silver", "bronze"].entries()) {
    const song = await read("songs/" + podium[i].song + "/badges");
    assert.equal(count(song, "song.weekly." + metal), 1);
  }
  assert.equal((await read("artists/" + rows[3].artist + "/badges")).total, 0);
  await worker();
  assert.deepEqual(await read(artistPath), first);
  console.log("Award eligibility, podium, three wins and replay passed");
  if (local) {
    assert.equal(local.version, "original");
    assert.equal(count(first, "artist.lifetime.first_release"), 1);
    assert.ok(first.items.every((a) => a.subject === "artist"));
    const owner = await context(local.owner);
    const page = await owner.newPage();
    await page.goto("/account");
    await page.getByRole("button", { name: "My medals" }).click();
    await page
      .locator(".card")
      .filter({ hasText: "artist.weekly.triple champion" })
      .getByRole("button", { name: "Pin medal" })
      .click();
    await page.getByRole("button", { name: "Remove pin 1" }).waitFor();
    assert.equal(
      (await read(artistPath)).items.find((a) => a.code === triple).slot,
      1,
    );
    for (const path of [artistPath, songPath]) {
      const publicPage = await guest.newPage();
      await publicPage.goto("/" + path.replace("badges", "medals"));
      // Server-rendered trophies can be visible before hydration. Retry only this read-only interaction.
      const details = publicPage.getByRole("dialog", { name: "Medal details" });
      const trophy = publicPage.locator(".trophies button").first();
      for (
        let attempt = 0;
        attempt < 4 && !(await details.isVisible());
        attempt++
      ) {
        await trophy.click({ timeout: 10000 });
        try {
          await details.waitFor({ timeout: 3500 });
        } catch (error) {
          if (error.name !== "TimeoutError") throw error;
        }
      }
      assert.ok(await details.isVisible(), path);
      await publicPage.close();
    }
    await owner.close();
    console.log("Release, owner pin and public medal galleries passed");
    const {
      rows: [{ id }],
    } = await admin.query("select id from identity.account where email=$1", [
      fanEmail,
    ]);
    // Use the same fan fixture as onboarding. Headless agents are ineligible.
    const fan = await context(id, "CampusCharts Local Fan Fixture/1.0");
    const saves = async (song, method = "PUT") => {
      const res = await fan.request.fetch("/v1/me/library/save/song/" + song, {
        method,
        headers: { Origin: origin, "X-CC-Request": "1" },
      });
      assert.equal(res.status(), 204);
    };
    await saves(rows[0].song);
    await saves(rows[0].song, "DELETE");
    await saves(rows[0].song);
    await worker();
    const progress = async () =>
      (await read("me/badges/progress", fan)).items.find(
        (a) => a.code === "fan.collector",
      );
    assert.equal((await progress()).count, 2);
    assert.equal(count(await read("me/badges", fan), "fan.collector"), 0);
    await saves(rows[1].song);
    await worker();
    assert.deepEqual(await progress(), {
      code: "fan.collector",
      count: 3,
      threshold: 3,
    });
    const history = await read("me/badges", fan);
    assert.equal(count(history, "fan.join"), 1);
    assert.equal(count(history, "fan.collector"), 1);
    assert.ok(history.items.every((a) => a.subject === "fan"));
    const dashboard = await fan.newPage();
    await dashboard.goto("/account");
    await dashboard
      .locator(".goalCC")
      .filter({ hasText: /fan.collector.*3 \/ 3/ })
      .waitFor();
    await dashboard.getByRole("button", { name: "My medals" }).click();
    await dashboard
      .locator(".card")
      .filter({ hasText: "fan.collector" })
      .waitFor();
    await fan.close();
    console.log("Fan distinct saves, progress and private collection passed");
  }
  await artists(3, third);
  await worker();
  const corrected = await read(artistPath);
  assert.equal(count(corrected, triple), 0);
  assert.equal(count(corrected, "artist.weekly.gold"), 2);
  assert.equal(count(corrected, "artist.weekly.bronze"), 1);
  assert.ok(corrected.items.every((a) => !a.slot));
  await artists(4);
  await worker();
  const restored = await read(artistPath);
  assert.equal(
    restored.items.find((a) => a.code === triple).id,
    first.items.find((a) => a.code === triple).id,
  );
  assert.ok(restored.items.every((a) => !a.slot));
  await worker();
  assert.deepEqual(await read(artistPath), restored);
  console.log("Award correction, restoration and duplicate replay passed");
  if (verified) {
    const { session, contexts } = profileFixture(
      { admin, key, browser, origin },
      "award-review",
    );
    const award = restored.items.find((a) => a.code === triple);
    const visible = async () =>
      (await read(artistPath)).items.some((a) => a.id === award.id);
    async function decide(
      ctx,
      action,
      status,
      approval,
      reason = "Disputed podium evidence",
    ) {
      const res = await ctx.request.post(
        "/v1/staff/awards/" + award.id + "/" + action,
        {
          headers: {
            Origin: origin,
            "X-CC-Request": "1",
            "X-CC-Reason": "CASE-AWARD",
            ...(approval ? { "X-CC-Approval": approval } : {}),
          },
          data: { reason },
        },
      );
      assert.equal(res.status(), status, action + " returned " + res.status());
      if (status === 202) return (await res.json()).approval_id;
    }
    try {
      const firstReviewer = await session("awards"),
        secondReviewer = await session("awards");
      const approval = await decide(firstReviewer, "revoke", 202);
      assert.ok(approval);
      await decide(firstReviewer, "revoke", 409, approval);
      await decide(
        secondReviewer,
        "revoke",
        409,
        approval,
        "Different evidence",
      );
      assert.ok(await visible());
      await decide(secondReviewer, "revoke", 204, approval);
      await worker();
      assert.equal(await visible(), false);
      await decide(secondReviewer, "reconsider", 403);
      await decide(firstReviewer, "reconsider", 204);
      assert.equal(await visible(), false);
      await worker();
      assert.ok(await visible());
      assert.equal(count(await read(artistPath), triple), 1);
      console.log(
        "Independent award revocation and worker reconsideration passed",
      );
    } finally {
      for (const ctx of contexts) await ctx.close();
    }
  }
  await guest.close();
}
