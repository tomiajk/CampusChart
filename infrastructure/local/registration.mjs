import assert from "node:assert/strict";
import { checkStudio, seedReviewer } from "./studio.mjs";
import { withCollaborator } from "./collaborators.mjs";
import { randomBytes } from "node:crypto";
import { checkEngagement, checkExclusions } from "./engagement.mjs";
import { checkBadges } from "./badges.mjs";
import { checkCharts } from "./charts.mjs";
import { checkMedia } from "./media.mjs";
import { mkdtempSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "../../apps/web/node_modules/playwright-core/index.mjs";

// This harness is called only after stack.mjs creates a disposable cluster.
export async function rehearse({
  setupProfile,
  run,
  launch,
  ready,
  route,
  host,
  web,
  api,
  freePort,
  dir,
  secret,
  url,
  owner,
  admin,
  newAdmin,
  cert,
  token,
  inbox,
  sinkPort,
}) {
  const read = (name) =>
    readFileSync(new URL("../" + name, import.meta.url), "utf8");
  const flags = Object.fromEntries(
    read("verified.env")
      .trim()
      .split(/\r?\n/)
      .map((line) => line.split("=")),
  );
  const a = secret(),
    w = secret(),
    key = Buffer.from(secret(), "hex").toString("base64");
  await admin.connect();
  try {
    await admin.query(
      "CREATE ROLE cc_account_api LOGIN PASSWORD '" +
        a +
        "'; CREATE ROLE cc_account_worker LOGIN PASSWORD '" +
        w +
        "'",
    );
    await admin.query(
      read("demo-grants.sql")
        .replaceAll("cc_api", "cc_account_api")
        .replaceAll("cc_worker", "cc_account_worker"),
    );
    await admin.query(
      "INSERT INTO staff.deployment(environment) VALUES('staging'); INSERT INTO membership.institution(state,kind,name,initials,registered_by) VALUES('Lagos','university','Staging Review University','SRU',gen_random_uuid())",
    );
    if (process.argv.includes("--founder")) {
      const selected = (
        await admin.query(
          "INSERT INTO identity.account(email) VALUES('registration@example.test') RETURNING id",
        )
      ).rows[0].id;
      const seed = read("founder.sql");
      await admin.query("SELECT set_config('campus.founder',$1,false)", [
        selected,
      ]);
      await admin.query("UPDATE staff.deployment SET environment='production'");
      await assert.rejects(admin.query(seed), /staging deployment required/);
      await admin.query("UPDATE staff.deployment SET environment='staging'");
      await admin.query(
        "select set_config('campus.expected_email','different@example.test',false)",
      );
      await assert.rejects(admin.query(seed), /founder identity mismatch/);
      await admin.query(
        "select set_config('campus.expected_email','registration@example.test',false)",
      );
      await admin.query(
        "insert into profiles.owner(account_id,username,name_key) values($1,'PriorProfile','priorprofile')",
        [selected],
      );
      await admin.query(
        "insert into profiles.artist(account_id,details) values($1,'{}')",
        [selected],
      );
      await admin.query(seed);
      await admin.query(seed);
      assert.equal(
        (
          await admin.query(
            "select 1 from profiles.artist a join profiles.owner o using(account_id) where account_id=$1 and inactive_since is not null and o.version=2",
            [selected],
          )
        ).rowCount,
        1,
      );
      await admin.query("select set_config('campus.expected_email','',false)");
      assert.equal(
        (await admin.query("select * from staff.live where founder_direct"))
          .rowCount,
        17,
      );
      await admin.query(
        "select set_config('campus.founder',gen_random_uuid()::text,false)",
      );
      await assert.rejects(admin.query(seed), /staff already provisioned/);
    }
    const directory = read("campuses.sql");
    await admin.query(directory);
    const active = async () =>
      (
        await admin.query(
          "SELECT id FROM membership.institution WHERE retired_at IS NULL ORDER BY id",
        )
      ).rows;
    const ids = await active();
    assert.equal(ids.length, 48);
    await admin.query(directory);
    assert.deepEqual(await active(), ids);
  } finally {
    await admin.end();
  }
  const port = await freePort(),
    webPort = await freePort(),
    origin = "http://" + host + ":" + port,
    site = await route(webPort, webPort);
  const bin = (name) =>
    join(dir, name + (process.platform === "win32" ? ".exe" : ""));
  await run(
    "go",
    [
      "build",
      "-tags=localintegration",
      "-o",
      dir + "/",
      "./cmd/worker",
      "./cmd/server",
    ],
    api,
  );
  const base = { CC_IDENTITY_KEY: key, CC_STAFF_ENVIRONMENT: "staging" };
  const media = process.argv.includes("--with-media");
  const catalogue = process.argv.includes("--catalogue");
  if (catalogue)
    assert.ok(
      media && process.argv.includes("--founder"),
      "Catalogue requires --with-media --founder",
    );
  if (media) {
    Object.assign(base, {
      LOCAL_OBJECT_DIR: mkdtempSync(join(dir, "objects-")),
      CC_R2_BUCKET_URL: "https://local.r2.cloudflarestorage.com/temporary",
      CC_R2_ACCESS_KEY: secret(),
      CC_R2_SECRET_KEY: secret(),
    });
    flags.API_MODULES += "," + flags.MEDIA_MODULES;
    flags.WORKER_MODULES += "," + flags.MEDIA_MODULES;
  }
  const worker = () =>
    run(bin("worker"), [], api, {
      ...base,
      CC_MODULES: flags.WORKER_MODULES,
      DATABASE_URL: url("cc_account_worker", w) + "&jit=off",
      BREVO_API_KEY: token,
      CC_EMAIL_FROM: "campuscharts@example.test",
      LOCAL_BREVO_PORT: String(sinkPort),
      LOCAL_SINK_CERT: cert,
    });
  launch(bin("server"), [], api, {
    ...base,
    CC_MODULES: flags.API_MODULES,
    CC_LISTEN: host + ":" + port,
    DATABASE_URL: url("cc_account_api", a) + "&jit=off",
    CC_GOOGLE_CLIENT_ID: "test",
    CC_GOOGLE_CLIENT_SECRET: "test",
    CC_WEB_ORIGIN: site,
    CC_GOOGLE_CALLBACK: site + "/v1/auth/google/callback",
  });
  await ready(origin + "/health/ready", 204);
  launch(
    process.execPath,
    [
      "node_modules/next/dist/bin/next",
      "start",
      "-H",
      host,
      "-p",
      String(webPort),
    ],
    web,
    { CC_API_ORIGIN: origin, CC_WEB_ORIGIN: site },
  );
  await ready("http://" + host + ":" + webPort + "/", 200);
  const browser = await chromium.launch({ channel: "chrome" });
  try {
    const ctx = await browser.newContext({
      ignoreHTTPSErrors: true,
      baseURL: site,
    });
    const page = await ctx.newPage(),
      address = "registration@example.test";
    const headers = { origin: site, "X-CC-Request": "1" };
    const caps = (await (await ctx.request.get("/v1/capabilities")).json())
      .capabilities;
    // Staff grants and collection switches must stay out of public discovery.
    for (const flag of [
      "moderation.review", "moderation.integrity", "moderation.escalation",
      "staff.access", "staff.approvals", "staff.roles", "staff.audit.read",
      "analytics.collect",
    ]) {
      assert.ok(flags.API_MODULES.split(",").includes(flag), flag);
      assert.ok(!caps.includes(flag), flag);
    }
    const requireModules = (apiFlags, workerFlags) => {
      for (const flag of apiFlags) assert.ok(caps.includes(flag), flag);
      const workers = flags.WORKER_MODULES.split(",");
      for (const flag of workerFlags) assert.ok(workers.includes(flag), flag);
    };
    requireModules([
      "discovery.search", "discovery.suggestions", "discovery.filters",
      "discovery.genres", "discovery.releases", "discovery.emerging",
      "discovery.rising", "discovery.trends", "discovery.history",
      "discovery.recommendations", "discovery.following", "discovery.editorial",
    ], ["discovery.cleanup"]);
    requireModules(
      ["notifications.inbox", "notifications.preferences"],
      ["notifications.delivery", "notifications.digests", "notifications.grouping", "notifications.cleanup", "notifications.charts", "notifications.awards", "notifications.releases"],
    );
    requireModules(
      ["analytics.reports", "analytics.songs", "analytics.audience", "analytics.referrals", "analytics.releases", "analytics.export"],
      ["analytics.cleanup"],
    );
    requireModules(
      ["moderation.reports", "moderation.appeals", "moderation.evidence", "moderation.rights"],
      ["moderation.escalation", "moderation.cleanup", "staff.operations"],
    );
    requireModules(
      ["identity.recovery", "institutions.directory", "institutions.membership", "profiles.fan", "profiles.artist"],
      ["identity.recovery", "identity.delivery", "music.cleanup", "profiles.cleanup"],
    );
    for (const flag of ["profiles.media", "music.artwork"])
      assert.equal(caps.includes(flag), media);
    assert.ok(
      !caps.includes("identity.demo") &&
        caps.includes("identity.google") &&
        caps.includes("identity.email") &&
        caps.includes("identity.signup"),
    );
    assert.equal(
      (await ctx.request.post("/v1/auth/demo", { headers })).status(),
      404,
    );
    const start = await ctx.request.post("/v1/auth/google", {
      headers,
      data: { link: false },
    });
    assert.equal(start.status(), 200);
    const dest = new URL((await start.json()).url);
    assert.equal(dest.origin, "https://accounts.google.com");
    assert.equal(
      dest.searchParams.get("redirect_uri"),
      site + "/v1/auth/google/callback",
    );
    assert.equal(dest.searchParams.get("code_challenge_method"), "S256");
    assert.ok(
      (await ctx.cookies()).some(
        (c) => c.name === "__Host-cc-google" && c.secure && c.httpOnly,
      ),
    );
    const rejected = await ctx.request.get(
      "/v1/auth/google/callback?state=wrong&code=test",
    );
    assert.equal(rejected.status(), 401);
    assert.equal(rejected.headers()["referrer-policy"], "no-referrer");
    assert.ok(
      !(await ctx.cookies()).some((c) => c.name === "__Host-cc-google"),
    );
    async function campuses(query = "") {
      const response = await ctx.request.get("/v1/institutions" + query);
      assert.equal(response.status(), 200);
      return response.json();
    }
    assert.equal((await campuses("?q=SRU")).items.length, 0);
    assert.equal((await campuses("?q=Zaria")).items[0].initials, "ABU");
    const first = await campuses();
    assert.equal(first.items.length, 25);
    const last = await campuses(
      "?cursor=" + encodeURIComponent(first.next_cursor),
    );
    assert.equal(last.next_cursor, "");
    const schools = first.items.concat(last.items);
    assert.equal(new Set(schools.map((s) => s.id)).size, 48);
    assert.equal(new Set(schools.map((s) => s.state)).size, 37);
    const founder = process.argv.includes("--founder");
    for (const role of founder
      ? ["admin", "artist", "fan"]
      : ["artist", "fan"]) {
      const firstLogin = role === (founder ? "admin" : "artist");
      const email = firstLogin ? address : role + "@example.test";
      const session = firstLogin
        ? ctx
        : await browser.newContext({
            baseURL: site,
            ignoreHTTPSErrors: true,
            userAgent: "CampusCharts Local " + role + " Fixture/1.0",
          });
      const current = firstLogin ? page : await session.newPage();
      await current.goto("/sign-up");
      await current.locator("input[name=contact]").fill(email);
      await current.getByRole("button", { name: /Get email code/ }).click();
      const field = current.locator("input[name=code]");
      await field.waitFor();
      assert.equal(
        (await session.request.get("/v1/me/profiles/fan")).status(),
        401,
      );
      await worker();
      const code = inbox.get(email);
      assert.ok(code && code.length === 6);
      await field.fill(code);
      await current
        .getByRole("button", { name: "Verify and continue" })
        .click();
      await current.waitForURL("**/account");
      if (process.argv.includes("--founder") && role === "admin") {
        await current.getByRole("heading", { name: "Administrator" }).waitFor();
        for (const path of [
          "profiles/fan",
          "profiles/artist",
          "songs",
          "library",
          "media",
        ])
          assert.equal(
            (await session.request.get("/v1/me/" + path)).status(),
            403,
            path,
          );
      } else {
        assert.equal(
          (await session.request.get("/v1/me/profiles/fan")).status(),
          200,
        );
        await setupProfile(current, role, async (path, status) => {
          const res = await session.request.get(path);
          assert.equal(res.status(), status, path);
          return res.json();
        });
      }
      if (process.argv.includes("--founder")) {
        const prep = await (
          await session.request.get("/v1/me/staff-preparation")
        ).json();
        assert.equal(prep.founder_direct, role === "admin");
        assert.equal(prep.dashboard_access, role === "admin");
        const dashboardLink = current.getByRole("link", {
          name: /Admin Dashboard/,
        });
        if (role !== "admin") assert.equal(await dashboardLink.count(), 0);
        assert.equal(
          (await session.request.get("/v1/staff/dashboard")).status(),
          403,
        );
        if (role === "admin") {
          await dashboardLink.click();
          await current.waitForURL("**/staff/admin");
          await current
            .getByRole("heading", { name: "Platform snapshot" })
            .waitFor();
          const counts = await (
            await session.request.get("/v1/staff/dashboard")
          ).json();
          for (const field of [
            "artists",
            "recordings",
            "songs",
            "chart_activations",
            "chart_editions",
          ])
            assert.equal(counts[field], 0, field);
          await current.getByRole("heading", { name: "First chart" }).waitFor();
          for (const path of [
            "roles",
            "audit",
            "cases",
            "dashboard",
            "operations",
          ]) {
            assert.equal(
              (await session.request.get("/v1/staff/" + path)).status(),
              200,
              path,
            );
          }
          const write = await session.request.post("/v1/admin/institutions", {
            headers: { ...headers, "X-CC-Reason": "CASE-FOUNDER" },
            data: {
              name: "Riverbank Polytechnic",
              state: "Ondo",
              initials: "RBP",
              kind: "polytechnic",
              departments: [{ faculty: "Science", name: "Physics" }],
            },
          });
          assert.equal(write.status(), 201);
          assert.equal((await campuses("?q=RBP")).items.length, 1);
          assert.equal(
            (
              await session.request.delete("/v1/staff/session", { headers })
            ).status(),
            204,
          );
          assert.equal(
            (await session.request.get("/v1/staff/dashboard")).status(),
            403,
          );
        } else {
          assert.equal(
            (
              await session.request.post("/v1/staff/session", { headers })
            ).status(),
            403,
          );
        }
        console.log(role + " founder boundary passed");
      }
      if (catalogue && role === "artist") {
        const db = newAdmin();
        await db.connect();
        try {
          const reviewer = randomBytes(32).toString("base64url");
          await seedReviewer(db, key, reviewer);
          const options = {
            browser,
            origin: site,
            admin: db,
            key,
            initials: "UNILAG",
          };
          await withCollaborator(options, (collaborator) =>
            checkStudio({
              ...options,
              collaborator,
              worker,
              reviewer,
              page: current,
              manualOnly: true,
            }),
          );
          assert.equal(
            (await db.query("select id from music.catalogue")).rowCount,
            1,
          );
          console.log("Verified catalogue publication passed");
        } finally {
          await db.end();
        }
      }
      if (catalogue && role === "fan") {
        const db = newAdmin();
        await db.connect();
        try {
          await checkEngagement({
            page: current,
            origin: site,
            audit: db,
            email,
          });
          await checkExclusions({ page: current, origin: site, browser });
        } finally {
          await db.end();
        }
      }
      assert.equal(
        (await session.request.post("/v1/auth/refresh", { headers })).status(),
        200,
      );
      assert.equal(
        (await session.request.post("/v1/auth/logout", { headers })).status(),
        204,
      );
      assert.equal(
        (await session.request.get("/v1/me/profiles/fan")).status(),
        401,
      );
      await worker();
      await session.close();
    }
    if (catalogue) {
      const db = newAdmin();
      await db.connect();
      try {
        const options = {
          browser,
          origin: site,
          admin: db,
          key,
          worker,
          verified: true,
        };
        const chart = await checkCharts(options);
        await checkBadges({
          ...options,
          ...chart,
          artistEmail: "artist@example.test",
          fanEmail: "fan@example.test",
        });
      } finally {
        await db.end();
      }
    }
    console.log(
      "Registration, inbox verification, sessions and Google state rejection passed",
    );
    if (process.argv.includes("--founder")) {
      const db = newAdmin();
      await db.connect();
      try {
        const { rows } = await db.query(
          "select id from identity.account where email in ('fan@example.test','registration@example.test') order by email",
        );
        assert.equal(rows.length, 2);
        // Model the two fresh authenticator proofs used by the separate bootstrap rehearsal.
        await db.query(
          "update identity.account set factor=uuid_send(gen_random_uuid()) where id=any($1::uuid[])",
          [rows.map((r) => r.id)],
        );
        await db.query(
          "update identity.session set revoked_at=null,authenticator_until=now()+interval '5 minutes' where account_id=any($1::uuid[])",
          [rows.map((r) => r.id)],
        );
        await run("go", ["run", "./cmd/staff-bootstrap"], api, {
          DATABASE_URL: owner,
          CC_STAFF_ENVIRONMENT: "staging",
          CC_BOOTSTRAP_CONFIRM: "staging",
          CC_OWNER_ACCOUNT: rows[1].id,
          CC_ADMIN_ACCOUNT: rows[0].id,
        });
        assert.equal(
          (await db.query("select * from staff.staging_founder")).rowCount,
          0,
        );
        assert.equal(
          (await db.query("select * from staff.live where founder_direct"))
            .rowCount,
          0,
        );
        assert.equal(
          (
            await db.query(
              "select * from staff.live where account=$1 and role='access_admin'",
              [rows[0].id],
            )
          ).rowCount,
          1,
        );
        console.log("Founder handover passed");
      } finally {
        await db.end();
      }
    }
    if (media) {
      const db = newAdmin();
      await db.connect();
      try {
        await checkMedia({
          admin: db,
          worker,
          browser,
          key,
          origin: site,
          objects: base.LOCAL_OBJECT_DIR,
          initials: "UNILAG",
        });
        assert.equal(inbox.get("media@example.test"), true);
      } finally {
        await db.end();
      }
    }
  } finally {
    await browser.close();
  }
  await run("go", ["test", "-count=1", "./internal/identity"], api, {
    TEST_DATABASE_URL: owner,
  });
}
