import assert from "node:assert/strict";
import { once } from "node:events";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "../../apps/web/node_modules/playwright-core/index.mjs";

// Only the temporary cluster created by stack.mjs is used here. No supplied DSN.
export async function rehearse({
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
  owner,
  admin,
  route,
}) {
  const modules = "badges.catalogue,charts.current,charts.history";
  const reader = secret(),
    worker = secret();
  const executable = (name) =>
    join(dir, name + (process.platform === "win32" ? ".exe" : ""));
  await run("go", ["run", "./cmd/migrate"], api, {
    MIGRATION_DATABASE_URL: owner,
  });
  await run(
    "go",
    [
      "build",
      "-tags=timetzdata",
      "-trimpath",
      "-o",
      dir + "/",
      "./cmd/server",
      "./cmd/worker",
    ],
    api,
  );
  await admin.connect();
  let browser;
  try {
    await admin.query(`
      CREATE ROLE campuscharts_reader LOGIN PASSWORD '${reader}';
      CREATE ROLE campuscharts_worker LOGIN PASSWORD '${worker}';
      INSERT INTO staff.deployment(environment) VALUES ('staging');
    `);
    for (const file of ["public-reader.sql", "staging-worker.sql"])
      await admin.query(
        readFileSync(new URL("../" + file, import.meta.url), "utf8"),
      );
    const permissions = await admin.query(`
      SELECT has_table_privilege('campuscharts_reader','identity.account','SELECT') AS private,
             has_table_privilege('campuscharts_reader','cc_meta.migrations','UPDATE') AS ledger,
             has_table_privilege('campuscharts_worker','staff.deployment','UPDATE') AS deployment
    `);
    assert.deepEqual(permissions.rows[0], {
      private: false,
      ledger: false,
      deployment: false,
    });
    await run(executable("worker"), [], api, {
      CC_MODULES: "staff.operations",
      CC_STAFF_ENVIRONMENT: "staging",
      DATABASE_URL: url("campuscharts_worker", worker),
    });
    const heartbeat = await admin.query(
      "SELECT healthy FROM staff.heartbeat WHERE environment='staging'",
    );
    assert.equal(heartbeat.rows[0]?.healthy, true);
    const apiPort = await freePort();
    const apiOrigin = "http://" + host + ":" + apiPort;
    launch(executable("server"), [], api, {
      CC_LISTEN: host + ":" + apiPort,
      CC_MODULES: modules,
      DATABASE_URL: url("campuscharts_reader", reader),
    });
    await ready(apiOrigin + "/health/ready", 204);
    await run(
      process.execPath,
      ["../../contracts/checks/check.cjs", apiOrigin],
      web,
    );
    const webPort = await freePort();
    const webEnv = {
      CC_API_ORIGIN: apiOrigin,
      NEXT_TELEMETRY_DISABLED: "1",
      PORT: String(webPort),
    };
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
      webEnv,
    );
    await ready("http://" + host + ":" + webPort + "/", 200);
    const origin = await route(apiPort, webPort);
    const probe = async (expected) => {
      const [code] = await once(
        launch(
          process.execPath,
          ["../../infrastructure/ready.mjs"],
          web,
          webEnv,
        ),
        "exit",
      );
      assert.equal(code, expected);
    };
    await probe(0);
    browser = await chromium.launch({ channel: "chrome" });
    const page = await browser.newPage({
      ignoreHTTPSErrors: true,
      baseURL: origin,
    });
    await page.goto("/");
    await page.getByRole("heading", { name: "Latest charts" }).waitFor();
    await page.getByText("No matching editions on this page.").waitFor();
    assert.equal(await page.getByText("Sample data").count(), 0);
    const flags = await page.request.get("/v1/capabilities");
    assert.deepEqual(
      (await flags.json()).capabilities.sort(),
      modules.split(",").sort(),
    );
    assert.equal((await page.request.get("/v1/staff/roles")).status(), 404);
    // Simulate lost access without changing any migration content.
    await admin.query(
      "REVOKE SELECT ON cc_meta.migrations FROM campuscharts_reader",
    );
    assert.equal((await page.request.get("/health/ready")).status(), 503);
    assert.equal((await page.request.get("/health/live")).status(), 204);
    await probe(1);
    await admin.query(
      "GRANT SELECT ON cc_meta.migrations TO campuscharts_reader",
    );
    await probe(0);
    console.log(
      "Public rehearsal passed: migration replay, roles, heartbeat, contract, HTTPS, readiness loss and recovery",
    );
  } finally {
    await browser?.close();
    await admin.end();
  }
}
