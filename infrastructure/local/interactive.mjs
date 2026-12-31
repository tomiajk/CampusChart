import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "../../apps/web/node_modules/playwright-core/index.mjs";

// Only the temporary cluster created by stack.mjs is used here. No supplied DSN.
export async function rehearse({
  setupProfile,
  run,
  launch,
  ready,
  freePort,
  api,
  web,
  dir,
  host,
  secret,
  url,
  admin,
  route,
}) {
  const read = (name) =>
    readFileSync(new URL("../" + name, import.meta.url), "utf8");
  const cfg = Object.fromEntries(
    read("demo.env")
      .trim()
      .split(/\r?\n/)
      .map((line) => line.split("=")),
  );
  const a = secret(),
    w = secret();
  await admin.connect();
  try {
    await admin.query(
      "CREATE ROLE cc_api LOGIN PASSWORD '" +
        a +
        "'; CREATE ROLE cc_worker LOGIN PASSWORD '" +
        w +
        "'",
    );
    for (let i = 0; i < 2; i++)
      await admin.query(
        "BEGIN;" + read("demo-grants.sql") + read("demo.sql") + "COMMIT;",
      );
    assert.equal(
      (await admin.query("select count(*) from charts.edition")).rows[0].count,
      "2",
    );
  } finally {
    await admin.end();
  }
  const base = { CC_DEMO: "synthetic", CC_STAFF_ENVIRONMENT: "staging" };
  const worker = () =>
    run("go", ["run", "./cmd/worker"], api, {
      ...base,
      CC_MODULES: cfg.WORKER_MODULES,
      DATABASE_URL: url("cc_worker", w) + "&jit=off",
    });
  await worker();
  const port = await freePort(),
    origin = "http://" + host + ":" + port;
  const binary = join(
    dir,
    "server" + (process.platform === "win32" ? ".exe" : ""),
  );
  await run("go", ["build", "-o", binary, "./cmd/server"], api);
  launch(binary, [], api, {
    ...base,
    CC_LISTEN: host + ":" + port,
    CC_IDENTITY_KEY: Buffer.from(secret(), "hex").toString("base64"),
    CC_MODULES: cfg.API_MODULES,
    DATABASE_URL: url("cc_api", a) + "&jit=off",
  });
  await ready(origin + "/health/ready", 204);
  const webPort = await freePort(),
    site = await route(webPort, webPort);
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
    { CC_API_ORIGIN: origin, CC_WEB_ORIGIN: site, CC_DEMO: "synthetic" },
  );
  await ready("http://" + host + ":" + webPort + "/", 200);
  const browser = await chromium.launch({ channel: "chrome" });
  try {
    for (const role of ["artist", "fan"]) {
      const ctx = await browser.newContext({
        ignoreHTTPSErrors: true,
        baseURL: site,
      });
      const page = await ctx.newPage();
      page.on("response", (r) => {
        if (r.status() >= 400)
          console.log(r.status(), new URL(r.url()).pathname);
      });
      await page.goto("/sign-up");
      await page.getByRole("button", { name: "Start a demo" }).click();
      await page.waitForURL("**/account");
      const call = async (path, status) => {
        const r = await ctx.request.get(path);
        assert.equal(r.status(), status, path);
        return r.json();
      };
      assert.equal((await call("/v1/charts", 200)).items.length, 2);
      await setupProfile(page, role, call);
      await call("/v1/me/recaps/" + new Date().getUTCFullYear(), 200);
      await call("/v1/me/library?action=block&type=artist", 200);
      await call("/v1/me/library?action=mute&type=artist", 200);
      assert.equal((await ctx.request.post("/v1/auth/demo")).status(), 403);
      const headers = { origin: site, "X-CC-Request": "1" };
      const upload = await page.evaluate(async () => {
        const canvas = document.createElement("canvas");
        canvas.width = canvas.height = 1200;
        canvas.getContext("2d").fillRect(0, 0, 1200, 1200);
        const body = await new Promise((resolve) => canvas.toBlob(resolve));
        const result = await fetch("/v1/me/media?kind=fan", {
          method: "POST",
          headers: { "X-CC-Request": "1" },
          body,
        });
        return result.status;
      });
      assert.equal(upload, 201);
      assert.equal(
        (
          await ctx.request.post("/v1/auth/logout", {
            headers: { ...headers, origin: "https://cross-site.invalid" },
          })
        ).status(),
        403,
      );
      assert.equal(
        (await ctx.request.post("/v1/auth/refresh", { headers })).status(),
        200,
      );
      assert.equal(
        (await ctx.request.post("/v1/auth/demo", { headers })).status(),
        409,
      );
      assert.equal(
        (await ctx.request.post("/v1/auth/logout", { headers })).status(),
        204,
      );
      assert.equal(
        (await ctx.request.get("/v1/me/profiles/fan")).status(),
        401,
      );
      await ctx.close();
    }
    await worker();
  } finally {
    await browser.close();
  }
}
