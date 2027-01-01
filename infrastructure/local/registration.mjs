import assert from "node:assert/strict";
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
    for (const role of ["artist", "fan"]) {
      const session =
        role === "artist"
          ? ctx
          : await browser.newContext({
              baseURL: site,
              ignoreHTTPSErrors: true,
              userAgent: "CampusCharts Local Fan Fixture/1.0",
            });
      const current = role === "artist" ? page : await session.newPage();
      await current.goto("/sign-up");
      await current
        .locator("input[name=contact]")
        .fill(role === "artist" ? address : "fan@example.test");
      await current.getByRole("button", { name: /Get email code/ }).click();
      const field = current.locator("input[name=code]");
      await field.waitFor();
      assert.equal(
        (await session.request.get("/v1/me/profiles/fan")).status(),
        401,
      );
      await worker();
      const code = inbox.get(role === "artist" ? address : "fan@example.test");
      assert.ok(code && code.length === 6);
      await field.fill(code);
      await current
        .getByRole("button", { name: "Verify and continue" })
        .click();
      await current.waitForURL("**/account");
      assert.equal(
        (await session.request.get("/v1/me/profiles/fan")).status(),
        200,
      );
      await setupProfile(current, role, async (path, status) => {
        const res = await session.request.get(path);
        assert.equal(res.status(), status, path);
        return res.json();
      });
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
    console.log(
      "Registration, inbox verification, sessions and Google state rejection passed",
    );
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
