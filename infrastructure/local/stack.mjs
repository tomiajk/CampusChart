import { checkRecovery, checkRevocation } from "./sessions.mjs";
import { connect } from "node:net";
import { checkDiscovery } from "./discovery.mjs";
import EmbeddedPostgres from "embedded-postgres";
import { spawn, execFileSync } from "node:child_process";
import { checkNotifications, notificationSink } from "./notifications.mjs";
import { withCollaborator } from "./collaborators.mjs";
import { checkSharing } from "./sharing.mjs";
import { checkArtistAdmin } from "./artist-admin.mjs";
import { checkMedia } from "./media.mjs";
import { checkMembership } from "./membership.mjs";
import { checkStaff } from "./staff.mjs";
import { checkModeration } from "./moderation.mjs";
import { checkAnalytics, seedPublishedArtist } from "./analytics.mjs";
import { checkCharts } from "./charts.mjs";
import { checkEngagement } from "./engagement.mjs";
import { checkStudio, seedReviewer } from "./studio.mjs";
import { randomBytes, X509Certificate, createHash } from "node:crypto";
import { cpSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import http from "node:http";
import https from "node:https";
import { once } from "node:events";
import { setTimeout as delay } from "node:timers/promises";
import assert from "node:assert/strict";
import { chromium } from "../../apps/web/node_modules/playwright-core/index.mjs";

const interactive = process.argv.includes("--interactive");
const registration = process.argv.includes("--registration");
const rehearsal = registration || interactive || process.argv.includes("--public-rehearsal");
const test = rehearsal || process.argv.includes("--test");
const host = "127.0.0.1";
let origin;
const api = resolve("../../apps/api"),
  web = resolve("../../apps/web");
const bootstrapOnly = test && process.argv.includes("--bootstrap-only");
const nextCode = new Map();
const dir = mkdtempSync(join(tmpdir(), "cc-local-"));
const secret = () => randomBytes(32).toString("hex");
const reviewer = randomBytes(32).toString("base64url");
const password = secret(),
  token = secret(),
  key = randomBytes(32).toString("base64");
const cluster = (name) => new EmbeddedPostgres({
  databaseDir: join(dir, name),
  port: 55432,
  user: "postgres",
  password,
  // Windows may otherwise use WIN1252 for titles supplied by UTF-8 clients.
  initdbFlags: ["--no-sync", "--encoding=UTF8"],
  authMethod: "scram-sha-256",
  postgresFlags: ["-h", host],
  onLog: (line) => {
    const grant =
      /permission denied for (?:table|schema|sequence|view) \w+/.exec(line);
    if (test && grant) console.error(grant[0]);
  },
});
let db = cluster("data");
const env = Object.fromEntries(
  Object.entries(process.env).filter(
    ([name]) => !/^(CC_|PG|BREVO_API_KEY|RESEND_API_KEY|.*DATABASE_URL|NODE_OPTIONS)/i.test(name),
  ),
);
const children = new Set(),
  servers = [];
let browser,
  started,
  stopping = false;
for (const signal of ["SIGINT", "SIGTERM"])
  process.once(signal, () => {
    stopping = true;
  });
function launch(bin, args, cwd, extra) {
  const child = spawn(bin, args, {
    cwd,
    env: { ...env, ...extra },
    stdio: "inherit",
    windowsHide: true,
  });
  if (child.pid) children.add(child);
  child.once("exit", () => children.delete(child));
  return child;
}
async function run(bin, args, cwd, extra) {
  const [code] = await once(launch(bin, args, cwd, extra), "exit");
  if (code !== 0) throw Error(bin + " failed");
}
async function listen(server, port) {
  servers.push(server);
  server.listen(port, host);
  await once(server, "listening");
  return server.address().port;
}
async function ready(url, status) {
  const deadline = Date.now() + 90_000;
  while (Date.now() < deadline && !stopping) {
    const res = await fetch(url, { signal: AbortSignal.timeout(10000) }).catch(
      () => null,
    );
    if (res?.status === status) return;
    if (res?.status === 500)
      throw Error("Compilation or server error at " + url);
    await delay(300);
  }
  throw Error("Unavailable " + url);
}
const inbox = new Map();
const mail = notificationSink(secret(), test);
async function routeHTTPS(tls, apiPort, webPort) {
  const httpsPort = await listen(
    https
      .createServer(tls, (req, res) => {
        if (
          "https://" + req.headers.host !== origin ||
          !req.url.startsWith("/") ||
          req.url.startsWith("//")
        )
          return res.writeHead(400).end();
        const port = /^\/(v1|health)\//.test(req.url) ? apiPort : webPort;
        const upstream = http.request(
          {
            host,
            port,
            path: req.url,
            method: req.method,
            headers: {
              ...req.headers,
              "x-forwarded-proto": "https",
              "x-forwarded-host": req.headers.host,
            },
          },
          (response) => {
            res.writeHead(response.statusCode, response.headers);
            response.pipe(res);
          },
        );
        upstream.on("error", () => {
          if (res.destroyed || res.writableEnded) return;
          if (res.headersSent) res.destroy();
          else res.writeHead(502).end();
        });
        req.pipe(upstream);
      })
      .on("upgrade", (req, socket, head) => {
        // Next dev waits for its HMR socket before hydrating client components.
        if (
          req.headers.origin !== origin ||
          "https://" + req.headers.host !== origin ||
          !/^\/_next\/hmr(?:\?|$)/.test(req.url)
        )
          return socket.destroy();
        const upstream = connect(webPort, host, () => {
          upstream.write(
            "GET " +
              req.url +
              " HTTP/1.1\r\n" +
              Object.entries(req.headers)
                .map(([k, v]) => k + ": " + v)
                .join("\r\n") +
              "\r\n\r\n",
          );
          upstream.write(head);
          upstream.pipe(socket).pipe(upstream);
        });
        socket.on("error", () => upstream.destroy());
        socket.on("close", () => upstream.destroy());
        upstream.on("error", () => socket.destroy());
        upstream.on("close", () => socket.destroy());
      }),
    test ? 0 : 8443,
  );
  origin = "https://" + host + ":" + httpsPort;
}
async function main() {
  const cert = join(dir, "cert.pem"),
    privateKey = join(dir, "key.pem");
  await run(
    process.platform === "win32"
      ? "C:/Program Files/Git/usr/bin/openssl.exe"
      : "openssl",
    [
      "req",
      "-x509",
      "-newkey",
      "rsa:2048",
      "-nodes",
      "-days",
      "1",
      "-subj",
      "/CN=localhost",
      "-addext",
      "subjectAltName=IP:127.0.0.1",
      "-keyout",
      privateKey,
      "-out",
      cert,
      "-quiet",
    ],
    dir,
  );
  const tls = { key: readFileSync(privateKey), cert: readFileSync(cert) };
  const sinkPort = await listen(
    https.createServer(tls, async (req, res) => {
      if (registration && req.url === "/v3/smtp/email") {
        if (req.method !== "POST" || req.headers["api-key"] !== token || req.headers.authorization)
          return res.writeHead(403).end();
        try {
          let raw = "";
          for await (const chunk of req) raw += chunk;
          const mail = JSON.parse(raw);
          assert.equal(mail.sender.email, "campuscharts@example.test");
          assert.equal(mail.to.length, 1);
          const recipient = mail.to[0].email;
          assert.ok(["registration@example.test", "fan@example.test","artist@example.test"].includes(recipient) ||
            (process.argv.includes("--with-media") && recipient === "media@example.test"));
          inbox.set(recipient, true);
          assert.match(mail.headers.idempotencyKey, /^[0-9a-f-]{36}$/);
          assert.doesNotMatch(mail.subject, /[0-9]{6}/);
          const code = mail.textContent.match(/\b[0-9]{6}\b/)?.[0];
          if (code) inbox.set(mail.to[0].email, code);
          return res.writeHead(201).end(JSON.stringify({ messageId: "local" }));
        } catch {
          return res.writeHead(400).end();
        }
      }
      if (req.url === "/notifications") return mail.receive(req, res);
      if (
        req.method !== "POST" ||
        req.headers.authorization !== "Bearer " + token
      )
        return res.writeHead(403).end();
      try {
        let raw = "";
        for await (const chunk of req) raw += chunk;
        const { target, code } = JSON.parse(raw);
        if (code) inbox.set(target, code);
        res.writeHead(204).end();
      } catch {
        res.writeHead(400).end();
      }
    }),
    0,
  );
  await db.initialise();
  await db.start();
  started = true;
  const url = (user, pw) =>
    "postgres://" +
    user +
    ":" +
    pw +
    "@127.0.0.1:55432/postgres?sslmode=disable";
  await run("go", ["run", "./cmd/migrate"], api, {
    MIGRATION_DATABASE_URL: url("postgres", password),
  });
  if (test && process.argv.includes("--recovery-drill")) {
    const binary = join(dir, process.platform === "win32" ? "worker.exe" : "worker");
    await run("go", ["build", "-o", binary, "./cmd/worker"], api);
    const database = url("postgres", password);
    const tick = () => run(binary, [], api, {
      DATABASE_URL: database,
      CC_STAFF_ENVIRONMENT: "staging",
      CC_MODULES: "staff.operations",
      CC_IDENTITY_KEY: key,
    });
    async function query(sql) {
      const client = db.getPgClient("postgres", host);
      await client.connect();
      try {
        return (await client.query(sql)).rows;
      } finally {
        await client.end();
      }
    }
    await query("insert into staff.deployment(environment) values ('staging')");
    await tick();
    const health = "select healthy, observed_at from staff.heartbeat where environment='staging'";
    const [before] = await query(health);
    assert.ok(before.healthy);
    await db.stop();
    started = false;
    // Only copy a shut-down cluster. Leave the source and backup untouched on restore.
    cpSync(join(dir, "data"), join(dir, "backup"), { recursive: true });
    await assert.rejects(tick, /failed$/);
    cpSync(join(dir, "backup"), join(dir, "restored"), { recursive: true });
    db = cluster("restored");
    await db.start();
    started = true;
    assert.deepEqual(await query(health), [before]);
    await run("go", ["run", "./cmd/migrate"], api, { MIGRATION_DATABASE_URL: database });
    await tick();
    const [after] = await query(health);
    assert.ok(after.healthy && after.observed_at > before.observed_at);
    console.log("Cold restore, database outage and worker recovery passed");
    // Exercise the last deployed API against the restored schema, without
    // checking out a branch or touching an external database.
    const archive = join(dir, "previous.tar");
    execFileSync("git", ["-C", resolve(api, "../.."), "archive", "--format=tar", "-o", archive,
      "0ffc81fa7936db282ee92910b00cfa73238d2f06", "apps/api"]);
    execFileSync("tar", ["-xf", archive, "-C", dir]);
    const port = await freePort();
    const base = "http://" + host + ":" + port;
    const reader = secret();
    await query("create role campuscharts_reader login password '" + reader + "'");
    await query(readFileSync(new URL("../public-reader.sql", import.meta.url), "utf8"));
    for (const [label, root] of [["candidate", api], ["previous", join(dir, "apps/api")]]) {
      const server = join(dir, label + (process.platform === "win32" ? ".exe" : ""));
      await run("go", ["build", "-o", server, "./cmd/server"], root);
      const child = launch(server, [], root, {
        CC_LISTEN: host + ":" + port,
        CC_MODULES: "badges.catalogue,charts.current,charts.history",
        DATABASE_URL: url("campuscharts_reader", reader),
      });
      const stopped = once(child, "exit");
      try {
        await ready(base + "/health/ready", 204);
        assert.equal(child.exitCode, null);
        const caps = await (await fetch(base + "/v1/capabilities")).json();
        assert.ok(caps.capabilities.includes("charts.current"));
        assert.equal((await fetch(base + "/v1/charts")).status, 200);
      } finally {
        child.kill();
        await stopped;
      }
    }
    assert.deepEqual(await query(health), [after]);
    console.log("Candidate to previous public API rollback passed");
    return;
  }
  // The URL always belongs to the ephemeral cluster initialized above.
  if (test && process.argv.includes("--integration-db")) {
    return run("go", ["test", "-count=1", "-v", "./tests/integration"], api, {
      TEST_DATABASE_URL: url("postgres", password),
    });
  }
  if (test && process.argv.includes("--catalogue-db")) {
    return run("go", ["test", "-count=1", "-run",
      "^Test(Media|Profiles|Music|Integration|Provider|Engagement|Chart|Ranking|Badge|Award)",
      "./tests/integration"], api, { TEST_DATABASE_URL: url("postgres", password) });
  }
  if (rehearsal) {
    const { rehearse } = await import(registration ? "./registration.mjs" : interactive ? "./interactive.mjs" : "./public-rehearsal.mjs");
    return rehearse({
      cert, inbox, token, sinkPort,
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
      owner: url("postgres", password),
      admin: db.getPgClient("postgres", host),
      newAdmin: () => db.getPgClient("postgres", host),
      route: async (apiPort, webPort) => {
        await routeHTTPS(tls, apiPort, webPort);
        return origin;
      },
    });
  }
  const admin = db.getPgClient("postgres", host);
  await admin.connect();
  const serverPass = secret(),
    workerPass = secret();
  try {
    await admin.query(`
 CREATE ROLE cc_api LOGIN PASSWORD '${serverPass}';
 CREATE ROLE cc_worker LOGIN PASSWORD '${workerPass}';
 GRANT USAGE ON SCHEMA cc_meta,identity TO cc_api,cc_worker;
 GRANT SELECT ON cc_meta.migrations TO cc_api,cc_worker;
 GRANT SELECT,INSERT,UPDATE,DELETE ON ALL TABLES IN SCHEMA identity TO cc_api;
 GRANT USAGE ON ALL SEQUENCES IN SCHEMA identity TO cc_api;
 -- Fictional campus for this temporary cluster only.
 INSERT INTO membership.institution(state,kind,name,initials,registered_by)
 VALUES ('Lagos','university','Local Test University','LTU',gen_random_uuid());
 GRANT USAGE ON SCHEMA profiles,membership,analytics,discovery,music,charts,engagement TO cc_api;
 GRANT SELECT,INSERT,UPDATE ON ALL TABLES IN SCHEMA profiles,membership TO cc_api;
 GRANT USAGE ON ALL SEQUENCES IN SCHEMA profiles,membership TO cc_api;
 GRANT SELECT,INSERT ON analytics.affiliation,analytics.coverage,analytics.daily,analytics.audience TO cc_api;
 GRANT UPDATE(ends_at) ON analytics.coverage TO cc_api;
 GRANT INSERT,UPDATE(downloads) ON analytics.export TO cc_api;
 GRANT SELECT,DELETE ON analytics.coverage,analytics.daily,analytics.affiliation,analytics.audience TO cc_worker;
 GRANT UPDATE(surface) ON analytics.daily TO cc_worker;
 GRANT DELETE ON analytics.export TO cc_worker;
 GRANT SELECT ON ALL TABLES IN SCHEMA discovery,notifications TO cc_api;
 GRANT INSERT,UPDATE ON discovery.selection,discovery.pick,discovery.dismissal TO cc_api;
 GRANT DELETE ON discovery.dismissal TO cc_api;
 GRANT USAGE ON SCHEMA discovery TO cc_worker;
 GRANT SELECT,DELETE,UPDATE(actor) ON discovery.selection,discovery.dismissal TO cc_worker;
 -- The discovery views call moderation.blocked as the querying role.
 GRANT USAGE ON SCHEMA moderation,badges TO cc_api;
 GRANT SELECT ON moderation.allowed,moderation.ticket,moderation.party,moderation.history,moderation.report,moderation.response,moderation.decision,moderation.appeal,moderation.origin,moderation.sanction,moderation.escalation,moderation.throttle TO cc_api;
 GRANT INSERT ON moderation.ticket,moderation.party,moderation.history,moderation.report,moderation.response,moderation.decision,moderation.appeal,moderation.origin,moderation.sanction,moderation.event,moderation.access_log,moderation.throttle TO cc_api;
 GRANT UPDATE ON moderation.ticket,moderation.decision,moderation.appeal,moderation.sanction TO cc_api;
 GRANT USAGE ON ALL SEQUENCES IN SCHEMA moderation TO cc_api;
 GRANT USAGE ON SCHEMA badges,charts,membership TO cc_worker;
 GRANT SELECT ON charts.delivery_v1,charts.official,charts.revision,membership.period,ranking.status,ranking.decision,engagement.event TO cc_worker;
 GRANT SELECT(id,email_verified_at) ON identity.account TO cc_worker;
 GRANT SELECT ON badges.definition,badges.rule_version,badges.award,badges.pin,badges.placement TO cc_worker;
 GRANT UPDATE(processed_at) ON badges.placement TO cc_worker;
 GRANT INSERT,UPDATE ON badges.award TO cc_worker;
 GRANT INSERT,DELETE ON badges.progress TO cc_worker;
 GRANT INSERT ON badges.event TO cc_worker,cc_api;
 GRANT DELETE ON badges.pin TO cc_worker,cc_api;
 GRANT INSERT,UPDATE ON badges.pin TO cc_api;
 GRANT INSERT ON badges.review TO cc_api;
 GRANT UPDATE(manual,reviewer,revoked_at,reason) ON badges.award TO cc_api;
 GRANT USAGE ON ALL SEQUENCES IN SCHEMA badges TO cc_worker,cc_api;
 GRANT SELECT ON badges.progress,badges.award,badges.definition,badges.pin,badges.rule_version TO cc_api;
 GRANT SELECT,INSERT,UPDATE ON engagement.throttle TO cc_api;
 GRANT SELECT,INSERT ON engagement.event,engagement.daily TO cc_api;
 GRANT INSERT,UPDATE ON engagement.preference TO cc_api;
 GRANT INSERT ON notifications.legacy,notifications.preference TO cc_api;
 GRANT UPDATE(read_at,archived_at) ON notifications.notice TO cc_api;
 GRANT USAGE ON SCHEMA notifications,profiles TO cc_worker;
 GRANT SELECT ON notifications.outbox,notifications.startup,notifications.preference,notifications.legacy,notifications.notice,notifications.mail,notifications.attempt,engagement.relationship TO cc_worker;
 GRANT SELECT(account_id,suspended) ON profiles.owner TO cc_worker;
 GRANT SELECT(id,account_id) ON profiles.artist TO cc_worker;
 GRANT SELECT ON engagement.exclusion TO cc_worker;
 GRANT SELECT(account_id,due_at),UPDATE(account_id) ON identity.deletion TO cc_worker;
 GRANT SELECT(phone),DELETE ON identity.account TO cc_worker;
 GRANT SELECT(account_id),DELETE ON identity.backup,identity.google,identity.session,identity.activation TO cc_worker;
 GRANT SELECT(account_id),UPDATE(account_id) ON identity.activity TO cc_worker;
 GRANT SELECT,UPDATE(state),DELETE ON profiles.media TO cc_worker;
 GRANT SELECT,UPDATE(media_completed_at) ON profiles.cleanup TO cc_worker;
 GRANT UPDATE(ready),DELETE ON music.artwork TO cc_worker;
 GRANT INSERT ON profiles.cleanup,profiles.event TO cc_worker;
 GRANT USAGE ON ALL SEQUENCES IN SCHEMA profiles TO cc_worker;
 GRANT DELETE ON engagement.relationship,badges.award TO cc_worker;
 GRANT UPDATE(since) ON ranking.coverage TO cc_worker;
 GRANT SELECT ON ranking.account_state TO cc_worker;
 GRANT DELETE ON integrations.flow,integrations.connection TO cc_api;
 GRANT INSERT ON integrations.revocation TO cc_api;
 -- Recipient locks serialize notification work with preference changes.
 GRANT SELECT(email),UPDATE(id) ON identity.account TO cc_worker;
 GRANT INSERT,DELETE ON notifications.notice TO cc_worker;
 GRANT UPDATE(id) ON notifications.notice TO cc_worker;
 GRANT INSERT,UPDATE ON notifications.mail,notifications.attempt TO cc_worker;
 GRANT DELETE ON notifications.attempt TO cc_worker;
 GRANT USAGE ON ALL SEQUENCES IN SCHEMA notifications TO cc_worker;
 GRANT SELECT,INSERT,DELETE ON engagement.history TO cc_api;
 GRANT USAGE ON SCHEMA engagement TO cc_worker;
 GRANT SELECT,DELETE,UPDATE(id) ON engagement.history TO cc_worker;
 GRANT INSERT,DELETE ON engagement.relationship TO cc_api;
 GRANT USAGE ON ALL SEQUENCES IN SCHEMA engagement TO cc_api;
 -- The staff schema requires an environment label even for an isolated cluster.
 ${bootstrapOnly ? "" : "INSERT INTO staff.deployment(environment) VALUES ('staging');"}
 GRANT USAGE ON SCHEMA staff,integrations TO cc_api;
 GRANT SELECT ON ALL TABLES IN SCHEMA integrations TO cc_api;
 GRANT INSERT,UPDATE ON integrations.claim,integrations.recording TO cc_api;
 GRANT INSERT ON integrations.review,integrations.event TO cc_api;
 GRANT UPDATE(resolved_at) ON integrations.report TO cc_api;
 GRANT INSERT,UPDATE ON integrations.flow,integrations.connection TO cc_api;
 GRANT INSERT,UPDATE,DELETE ON integrations.sync TO cc_api;
 GRANT USAGE ON SCHEMA integrations TO cc_worker;
 GRANT SELECT ON integrations.flow,integrations.connection,integrations.claim,integrations.public_link,integrations.revocation,integrations.sync TO cc_worker;
 GRANT DELETE ON integrations.flow,integrations.connection,integrations.claim,integrations.revocation TO cc_worker;
 GRANT UPDATE ON integrations.sync,integrations.connection,integrations.claim,integrations.revocation TO cc_worker;
 GRANT INSERT ON integrations.revocation TO cc_worker;
 GRANT USAGE ON ALL SEQUENCES IN SCHEMA integrations TO cc_api;
 GRANT SELECT ON staff.deployment,staff.configuration,staff.live,staff.principal,staff.session TO cc_api;
 GRANT INSERT ON staff.configuration,staff.audit,staff.session TO cc_api;
 GRANT UPDATE ON staff.principal,staff.session TO cc_api;
 GRANT SELECT ON staff.role,staff.audit,staff.entitlement,staff.proposal,staff.heartbeat,staff.alert,staff.incident,staff.timeline,staff.action,staff.operation_run TO cc_api;
 GRANT INSERT ON moderation.grant_scope TO cc_api;
 GRANT INSERT ON staff.alert,staff.principal,staff.entitlement,staff.proposal,staff.incident,staff.timeline,staff.action,staff.operation_run TO cc_api;
 GRANT UPDATE ON staff.entitlement,staff.proposal,staff.incident,staff.alert,staff.action TO cc_api;
 GRANT USAGE ON SCHEMA staff TO cc_worker;
 GRANT SELECT ON staff.deployment TO cc_worker;
 GRANT SELECT,INSERT,UPDATE ON staff.heartbeat TO cc_worker;
 GRANT DELETE ON staff.session TO cc_api;
 GRANT USAGE ON ALL SEQUENCES IN SCHEMA staff TO cc_api;
 GRANT USAGE ON SCHEMA music,analytics,ranking,moderation TO cc_worker;
 GRANT SELECT ON ALL TABLES IN SCHEMA music TO cc_api,cc_worker;
 GRANT INSERT,UPDATE ON music.song,music.artwork,music.credit,music.submission TO cc_api;
 GRANT DELETE ON music.song TO cc_api;
 GRANT INSERT ON music.review,music.revision TO cc_api;
 GRANT UPDATE ON music.song,music.submission TO cc_worker;
 GRANT INSERT ON music.event TO cc_api,cc_worker;
 GRANT USAGE ON ALL SEQUENCES IN SCHEMA music,ranking TO cc_api,cc_worker;
 GRANT INSERT ON ranking.status TO cc_worker;
 GRANT SELECT ON moderation.ticket,moderation.decision,moderation.sanction TO cc_worker;
 GRANT SELECT(created_at) ON moderation.throttle TO cc_worker;
 GRANT SELECT(ticket) ON moderation.response,moderation.report TO cc_worker;
 GRANT SELECT(decision) ON moderation.appeal TO cc_worker;
 GRANT INSERT ON moderation.escalation TO cc_worker;
 GRANT DELETE ON moderation.throttle,moderation.ticket,moderation.sanction,moderation.response TO cc_worker;
 GRANT UPDATE(target) ON moderation.ticket TO cc_worker;
 GRANT UPDATE(reporter,contact,reference,rights,explanation) ON moderation.report TO cc_worker;
 GRANT UPDATE(explanation,reference,appellant) ON moderation.appeal TO cc_worker;
 GRANT SELECT ON analytics.access,analytics.export TO cc_api,cc_worker;
 GRANT UPDATE(cancelled) ON analytics.export TO cc_api,cc_worker;
 GRANT SELECT ON charts.official,charts.placement,charts.series,
 engagement.policy,engagement.relationship,engagement.target,engagement.preference,engagement.exclusion TO cc_api;
 -- Account and activity triggers run as the caller even with these modules off.
 GRANT USAGE ON SCHEMA ranking,notifications TO cc_api;
 GRANT SELECT ON ALL TABLES IN SCHEMA ranking,charts TO cc_api;
 GRANT SELECT ON engagement.acquisition TO cc_api;
 GRANT INSERT ON ranking.run,ranking.decision TO cc_api;
 -- SHARE lock during publication. The immutable_decision trigger forbids edits.
 GRANT UPDATE ON ranking.decision TO cc_api;
 GRANT UPDATE(id) ON engagement.event TO cc_api;
 GRANT INSERT ON charts.activation,charts.series,charts.calculation,charts.proposal,charts.edition,charts.revision,charts.placement,charts.event TO cc_api;
 GRANT UPDATE(id) ON charts.series TO cc_api;
 GRANT USAGE ON ALL SEQUENCES IN SCHEMA charts TO cc_api;
 GRANT SELECT ON ranking.ruleset,ranking.run TO cc_worker;
 GRANT UPDATE(state,result,checksum,finished_at),DELETE ON ranking.run TO cc_worker;
 GRANT INSERT ON ranking.event TO cc_worker;
 GRANT INSERT ON ranking.status,notifications.notice TO cc_api;
 GRANT USAGE ON ALL SEQUENCES IN SCHEMA ranking,notifications TO cc_api;
 GRANT SELECT,DELETE ON identity.challenge,identity.attempt,identity.proof,identity.delivery TO cc_worker;
 GRANT UPDATE ON identity.delivery,identity.challenge TO cc_worker;`);
    if (test && !bootstrapOnly) await seedReviewer(admin, key, reviewer);
  } finally {
    await admin.end();
  }
  const binary = join(
    dir,
    process.platform === "win32" ? "server.exe" : "server",
  );
  await run(
    "go",
    ["build", "-tags=localintegration", "-o", binary, "./cmd/server"],
    api,
  );
  // Avoid reusing ports held by recently stopped Windows processes.
  async function freePort(retries = 5) {
    const probe = http.createServer();
    probe.listen(0, host);
    try {
      await once(probe, "listening");
    } catch (e) {
      if (retries && ["EACCES", "EADDRINUSE"].includes(e.code))
        return freePort(retries - 1);
      throw e;
    }
    const port = probe.address().port;
    await new Promise((resolve) => probe.close(resolve));
    return port;
  }
  const apiPort = await freePort();
  const apiOrigin = "http://" + host + ":" + apiPort;
  // Only automated tests supply a synthetic callback. Keep OAuth off in interactive preview.
  const channelModules = test
    ? "integrations.account_connections,integrations.analytics,"
    : "";
  const storage = {
    CC_PROVIDER_KEY: randomBytes(32).toString("base64"),
    CC_YOUTUBE_CLIENT_ID: "local-channel",
    CC_YOUTUBE_CLIENT_SECRET: secret(),
    CC_YOUTUBE_CALLBACK: "https://localhost/v1/connections/youtube/callback",
    LOCAL_OBJECT_DIR: mkdtempSync(join(dir, "objects-")),
    CC_R2_BUCKET_URL: "https://local.r2.cloudflarestorage.com/temporary",
    CC_R2_ACCESS_KEY: secret(),
    CC_R2_SECRET_KEY: secret(),
  };
  launch(binary, [], api, {
    CC_LISTEN: host + ":" + apiPort,
    ...storage,
    CC_STAFF_ENVIRONMENT: "staging",
    DATABASE_URL: url("cc_api", serverPass),
    CC_IDENTITY_KEY: key,
    CC_MODULES:
      "identity.sessions,identity.email,identity.recovery,identity.signup,profiles.fan,profiles.artist,profiles.media,institutions.directory,institutions.membership,discovery.institutions,discovery.search,discovery.suggestions,discovery.filters,discovery.genres,discovery.releases,discovery.emerging,discovery.rising,discovery.trends,discovery.history,discovery.recommendations,discovery.following,discovery.editorial,notifications.inbox,notifications.preferences,analytics.collect,analytics.reports,analytics.songs,analytics.audience,analytics.referrals,analytics.releases,analytics.export,moderation.reports,moderation.review,moderation.appeals,moderation.evidence,moderation.rights,moderation.integrity,moderation.escalation,badges.catalogue,badges.collections,badges.review,engagement.artist_follows,engagement.genre_follows,engagement.institution_follows,engagement.artist_likes,engagement.song_likes,engagement.favourites,engagement.saves,engagement.views,engagement.shares,engagement.outbound_clicks,engagement.history,engagement.recommendations,music.drafts,music.public,music.submissions,music.review,music.scheduling,music.artwork,integrations.song_links,integrations.profile_links,integrations.ownership_review,integrations.spotify,integrations.apple,integrations.youtube," +
      channelModules +
      (test ? "integrations.manual_refresh,analytics.providers," : "") +
      "integrations.soundcloud,integrations.audiomack,staff.access,staff.approvals,staff.roles,staff.audit.read,staff.operations,staff.dashboards,ranking.compute,ranking.preview,charts.publish,charts.current,charts.history",
  });
  await ready(apiOrigin + "/health/ready", 204);
  const directory = await (
    await fetch(apiOrigin + "/v1/institutions?q=LTU")
  ).json();
  const highlights = await fetch(
    apiOrigin + "/v1/institutions/" + directory.items[0].id + "/highlights",
  );
  assert.equal(highlights.status, 200);
  // Reuse the same build across repeated award reconciliation passes.
  const workerBinary = join(
    dir,
    process.platform === "win32" ? "worker.exe" : "worker",
  );
  await run(
    "go",
    ["build", "-tags=localintegration", "-o", workerBinary, "./cmd/worker"],
    api,
  );
  const worker = () =>
    run(workerBinary, [], api, {
      ...storage,
      CC_STAFF_ENVIRONMENT: "staging",
      CC_IDENTITY_KEY: key,
      DATABASE_URL: url("cc_worker", workerPass),
      CC_MODULES:
        channelModules +
        (test ? "integrations.youtube,integrations.sync," : "") +
        "identity.delivery,identity.sessions,profiles.cleanup,profiles.media,music.artwork,identity.email,identity.recovery,music.scheduling,engagement.cleanup,ranking.compute,ranking.cleanup,badges.awards,badges.milestones,badges.releases,badges.fan,discovery.cleanup,notifications.delivery,notifications.charts,notifications.awards,notifications.releases,notifications.collaborations,notifications.integrations,notifications.reminders,notifications.grouping,notifications.digests,notifications.email,notifications.cleanup,analytics.cleanup,moderation.escalation,moderation.cleanup" +
        (bootstrapOnly ? "" : ",staff.operations"),
      CC_DELIVERY_URL: "https://" + host + ":" + sinkPort + "/",
      CC_DELIVERY_TOKEN: token,
      CC_NOTIFICATION_SINK_URL:
        "https://" + host + ":" + sinkPort + "/notifications",
      CC_NOTIFICATION_SINK_TOKEN: mail.token,
      LOCAL_SINK_CERT: cert,
    });
  await worker();
  const webPort = await freePort();
  launch(
    process.execPath,
    [
      "node_modules/next/dist/bin/next",
      ...(process.argv.includes("--production-web")
        ? ["start"]
        : ["dev", "--webpack"]),
      "-H",
      host,
      "-p",
      String(webPort),
    ],
    web,
    { CC_API_ORIGIN: apiOrigin, NEXT_TELEMETRY_DISABLED: "1" },
  );
  await ready("http://127.0.0.1:" + webPort + "/sign-up", 200);
  await routeHTTPS(tls, apiPort, webPort);
  console.log(origin + "/sign-up");
  if (test)
    await check(worker, url("postgres", password), storage.LOCAL_OBJECT_DIR);
  else
    while (!stopping) {
      await worker();
      for (const [email, code] of inbox)
        console.log("Local inbox", email, code);
      inbox.clear();
      await delay(2500);
    }
}
try {
  await main();
} finally {
  await browser?.close();
  for (const server of servers) {
    server.close();
    server.closeAllConnections();
  }
  for (const child of children) {
    if (process.platform === "win32") spawnKill(child);
    else child.kill();
  }
  if (started) await db.stop();
  rmSync(dir, {
    recursive: true,
    force: true,
    maxRetries: 10,
    retryDelay: 200,
  });
}
function spawnKill(child) {
  try {
    execFileSync("taskkill", ["/pid", String(child.pid), "/t", "/f"], {
      stdio: "ignore",
    });
  } catch {}
}

async function check(worker, databaseURL, objects) {
  // Service worker installation checks TLS outside the page context.
  const args = [];
  if (process.argv.includes("--production-web")) {
    const spki = new X509Certificate(
      readFileSync(join(dir, "cert.pem")),
    ).publicKey.export({ type: "spki", format: "der" });
    args.push(
      "--ignore-certificate-errors-spki-list=" +
        createHash("sha256").update(spki).digest("base64"),
    );
  }
  browser = await chromium.launch({ channel: "chrome", args });
  if (bootstrapOnly) {
    const { checkBootstrap } = await import("./bootstrap.mjs");
    const bin = join(
      dir,
      process.platform === "win32" ? "staff-bootstrap.exe" : "staff-bootstrap",
    );
    await run("go", ["build", "-o", bin, "./cmd/staff-bootstrap"], api);
    const admin = db.getPgClient("postgres", host);
    await admin.connect();
    try {
      await checkBootstrap({
        admin,
        browser,
        origin,
        worker,
        inbox,
        key,
        bootstrap: async (owner, administrator, confirm = "staging") => {
          const [status] = await once(
            launch(bin, [], api, {
              DATABASE_URL: databaseURL,
              CC_STAFF_ENVIRONMENT: "staging",
              CC_BOOTSTRAP_CONFIRM: confirm,
              CC_OWNER_ACCOUNT: owner,
              CC_ADMIN_ACCOUNT: administrator,
            }),
            "exit",
          );
          return status;
        },
      });
    } finally {
      await admin.end();
    }
    return;
  }
  if (
    process.argv.includes("--providers-only") ||
    process.argv.includes("--collaborators-only")
  )
    return await onboard(worker, "artist");
  const sharingOnly = process.argv.includes("--sharing-only");
  const artistAdminOnly = process.argv.includes("--artist-admin-only");
  const mediaOnly = process.argv.includes("--media-only");
  if (mediaOnly && process.argv.includes("--with-release"))
    await onboard(worker, "artist");
  const membershipOnly = process.argv.includes("--membership-only");
  const lifecycleOnly = process.argv.includes("--lifecycle-only");
  const staffOnly = process.argv.includes("--staff-only");
  const moderationOnly = process.argv.includes("--moderation-only");
  const noticesOnly = process.argv.includes("--notifications-only");
  const analyticsOnly = process.argv.includes("--analytics-only");
  if (
    !sharingOnly &&
    !artistAdminOnly &&
    !mediaOnly &&
    !membershipOnly &&
    !lifecycleOnly &&
    !staffOnly &&
    !moderationOnly &&
    !analyticsOnly &&
    !noticesOnly &&
    !process.argv.includes("--charts-only")
  ) {
    for (const role of ["artist", "fan"]) await onboard(worker, role);
    await checkDiscovery(browser, origin);
  }
  const admin = db.getPgClient("postgres", host);
  await admin.connect();
  try {
    if (sharingOnly)
      return await checkSharing({
        browser,
        origin,
        admin,
        key,
        release: await seedPublishedArtist(admin),
      });
    if (artistAdminOnly)
      return await checkArtistAdmin({ browser, origin, admin, key });
    if (mediaOnly)
      return await checkMedia({ browser, origin, admin, key, worker, objects });
    if (membershipOnly)
      return await checkMembership({ browser, origin, admin, key });
    if (lifecycleOnly)
      return await checkCharts({
        browser,
        origin,
        admin,
        key,
        worker,
        lifecycleInbox: inbox,
      });
    if (!staffOnly && !moderationOnly && !analyticsOnly) {
      if (!noticesOnly)
        await checkCharts({ browser, origin, admin, key, worker });
      await checkNotifications({ browser, origin, admin, key, worker, mail });
    }
    if (!staffOnly && !noticesOnly) {
      const release = await seedPublishedArtist(admin);
      const scenario = { browser, origin, admin, key, worker, release };
      if (!moderationOnly) await checkAnalytics(scenario);
      if (!analyticsOnly) await checkModeration(scenario);
    }
    if (!analyticsOnly && !moderationOnly && !noticesOnly)
      await checkStaff({ browser, origin, admin, key, worker, inbox });
    if (!staffOnly && !analyticsOnly && !moderationOnly && !noticesOnly)
      await checkMembership({ browser, origin, admin, key });
    if (!staffOnly && !analyticsOnly && !moderationOnly && !noticesOnly) {
      await checkMedia({ browser, origin, admin, key, worker, objects });
      await checkArtistAdmin({ browser, origin, admin, key });
      const {
        rows: [release],
      } = await admin.query(
        "select id as song from music.catalogue where metadata->>'title'='Écho Transit'",
      );
      assert.ok(release);
      await checkSharing({ browser, origin, admin, key, release });
    }
  } finally {
    await admin.end();
  }
  console.log("Browser integration passed");
}

async function setupProfile(page, role, call) {
  const form = page.locator("form.joinForm");
  const submit = () => form.locator("button.primary").click();
  const name = role === "artist" ? "Local Artist" : "Local Fan";
  const initial = await call("/v1/me/profiles/fan", 200);
  assert.equal(initial.version, 0);
  assert.equal(initial.has_artist, false);
  await form
    .locator("label.pick")
    .filter({ has: page.locator("input[value=" + role + "]") })
    .click();
  await submit();
  await form.locator("input[name=name]").fill(name);
  const [query, school] = registration
    ? role === "artist" ? ["UNILAG", /University of Lagos/] : ["Akoka", /University of Lagos/]
    : interactive ? ["LDU", /Lagoon Demo University/] : ["LTU", /Local Test University/];
  await form.locator("input[type=search]").fill(query);
  await form.getByRole("button", { name: school }).click();
  if (role === "artist") await form.locator("input[name=genre]").fill("Soul");
  await submit();
  if (role === "artist")
    await form.locator("textarea[name=bio]").fill("Local biography");
  if (role === "fan")
    await form.getByText("Local Artist", { exact: true }).click();
  const path = "/v1/me/profiles/" + role;
  const saved = page.waitForResponse(
    (r) =>
      new URL(r.url()).pathname === path &&
      r.request().method() === (role === "artist" ? "POST" : "PATCH"),
  );
  await submit();
  const result = await saved;
  assert.ok(result.ok(), role + " save returned " + result.status());
  const profile = await result.json();
  assert.equal(profile.username, name);
  assert.equal(profile.role, role);
  assert.ok(profile.version > 0 && profile.institution_id);
  await page.getByRole("heading", { name, exact: true }).waitFor();
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.getByRole("heading", { name, exact: true }).waitFor();
  assert.equal((await call("/v1/me/role",200)).role,role);
  const persisted = await call(path, 200);
  assert.equal(persisted.institution_id, profile.institution_id);
  assert.equal(persisted.version, profile.version);
  if (role === "artist") {
    assert.equal(persisted.details.primary_genre, "Soul");
    assert.equal(persisted.details.biography, "Local biography");
    assert.ok(persisted.artist_id);
    await call("/v1/me/songs", 200);
  } else {
    const library = await call("/v1/me/library?action=follow&type=artist", 200);
    assert.equal(library.items.length, 1);
    assert.equal(library.items[0].name, "Local Artist");
  }
  console.log(role + " onboarding passed");
}

async function onboard(worker, role) {
  // Use a named local client fixture for the fan. The API deliberately
  // omits personal history for Chrome's default headless automation agent.
  const ctx = await browser.newContext({
    ignoreHTTPSErrors: true,
    ...(role === "fan"
      ? { userAgent: "CampusCharts Local Fan Fixture/1.0" }
      : {}),
  });
  const page = await ctx.newPage();
  page.setDefaultTimeout(45000);
  await page.goto(origin + "/sign-up", { waitUntil: "domcontentloaded" });
  const call = (path, expected, body) =>
    page.evaluate(
      async ({ path, expected, body }) => {
        const res = await fetch(
          path,
          body
            ? {
                method: "POST",
                headers: {
                  "Content-Type": "application/json",
                  "X-CC-Request": "1",
                },
                body: JSON.stringify(body),
              }
            : { cache: "no-store" },
        );
        if (res.status !== expected)
          throw Error(path + " returned " + res.status);
        if (res.status !== 204) return res.json();
      },
      { path, expected, body },
    );
  for (const name of ["live", "ready"]) await call("/health/" + name, 204);
  const { capabilities } = await call("/v1/capabilities", 200);
  for (const flag of [
    "identity.email",
    "identity.signup",
    "profiles.fan",
    "profiles.artist",
    "institutions.directory",
    "institutions.membership",
    "notifications.inbox",
    "notifications.preferences",
    // Collection is internal. The analytics scenario verifies its stored events.
    "analytics.reports",
    "analytics.songs",
    "analytics.audience",
    "analytics.referrals",
    "analytics.releases",
    "analytics.export",
    "moderation.reports",
    "moderation.appeals",
    "moderation.evidence",
    "moderation.rights",

    "discovery.institutions",
    "discovery.search",
    "discovery.suggestions",
    "discovery.filters",
    "discovery.genres",
    "discovery.releases",
    "discovery.emerging",
    "discovery.rising",
    "discovery.trends",
    "discovery.history",
    "discovery.recommendations",
    "discovery.following",
    "discovery.editorial",
    "music.drafts",
    "engagement.artist_follows",
    "charts.current",
    "charts.history",
    "badges.catalogue",
    "badges.collections",
  ])
    assert.ok(capabilities.includes(flag), flag);
  const target = role + "@example.com";
  const failures = [];
  page.on("response", (r) => {
    const path = new URL(r.url()).pathname;
    if (path.startsWith("/v1/") && r.status() >= 400)
      failures.push([path, r.status()]);
  });
  await verifyEmail(target);
  const cookies = async () => {
    const values = (await ctx.cookies()).filter((c) =>
      c.name.startsWith("__Host-cc-"),
    );
    assert.equal(values.length, 2);
    assert.ok(
      values.every(
        (c) => c.secure && c.httpOnly && c.sameSite === "Lax" && c.path === "/",
      ),
    );
    return values.find((c) => c.name === "__Host-cc-refresh").value;
  };
  const before = await cookies();
  await setupProfile(page, role, call);
  if (role === "artist") {
    const admin = db.getPgClient("postgres", host);
    await admin.connect();
    try {
      const remaining = (nextCode.get(target) ?? 0) - Date.now();
      if (remaining > 0) await delay(remaining);
      async function verificationCode() {
        nextCode.set(target, Date.now() + 60_000);
        inbox.delete(target);
        await worker();
        assert.ok(inbox.has(target), "missing reauth code");
        return inbox.get(target);
      }
      await withCollaborator({ admin, browser, key, origin }, (collaborator) =>
        checkStudio({
          page,
          browser,
          origin,
          reviewer,
          worker,
          collaborator,
          verificationCode,
        }),
      );
      for (const table of ["sync", "connection", "revocation"]) {
        assert.equal(
          (
            await admin.query(
              "select 1 from integrations." + table + " limit 1",
            )
          ).rowCount,
          0,
          table + " cleanup",
        );
      }
    } finally {
      await admin.end();
    }
  } else {
    const audit = db.getPgClient("postgres", host);
    await audit.connect();
    try {
      await checkEngagement({ page, origin, audit });
    } finally {
      await audit.end();
    }
  }
  // Leave the app before rotating cookies so background reads cannot race refresh.
  await page.goto(origin + "/v1/capabilities");
  await call("/v1/me/sessions", 200);
  await call("/v1/auth/refresh", 200, {});
  assert.ok(before !== (await cookies()));
  const refreshed = await call("/v1/me/profiles/" + role, 200);
  assert.equal(refreshed.role, role);
  // The provider scenario deliberately requests a fresh session, probes for
  // missing consent and tests the hourly manual refresh limit.
  assert.deepEqual(
    failures.map(([path, status]) => [
      path.replace(/\/links\/[a-f0-9-]{36}\//, "/links/{id}/"),
      status,
    ]),
    role === "artist"
      ? [
          ["/v1/me/connections/youtube", 403],
          ["/v1/me/links/{id}/analytics", 404],
          ["/v1/me/links/{id}/refresh", 429],
        ]
      : [],
  );
  if (role === "fan") {
    const admin = db.getPgClient("postgres", host);
    await admin.connect();
    try {
      await checkRecovery({ page, origin, admin, cookies, call });
    } finally {
      await admin.end();
    }
  }
  await call("/v1/auth/logout", 204, {});
  await call("/v1/me/sessions", 401);
  if (role === "fan") {
    await call("/v1/me/library", 401);
    await call("/v1/me/history/view", 401);
  }
  await call("/v1/me/profiles/" + role, 401);
  assert.ok(
    !(await ctx.cookies()).some((c) => c.name.startsWith("__Host-cc-")),
  );
  if (role === "fan") {
    await page.goto(origin + "/sign-in");
    await verifyEmail("artist@example.com");
    await page
      .getByRole("heading", { name: "Local Artist", exact: true })
      .waitFor();
    const follows = await call("/v1/me/library?action=follow&type=artist", 200);
    assert.deepEqual(follows.items, []);
    const admin = db.getPgClient("postgres", host);
    await admin.connect();
    try {
      await checkRevocation({ page, origin, admin, call });
    } finally {
      await admin.end();
    }
  }
  await ctx.close();

  async function verifyEmail(target) {
    // Production builds can reach the second login within the email cooldown.
    const remaining = (nextCode.get(target) ?? 0) - Date.now();
    if (remaining > 0) await delay(remaining);
    await page.locator("input[name=contact]").fill(target);
    assert.ok(await page.locator("button[value=google]").isDisabled());
    await page.getByText("Get email code", { exact: false }).click();
    await page.locator("input[name=code]").waitFor();
    nextCode.set(target, Date.now() + 60_000);
    await worker();
    assert.ok(inbox.has(target), "missing email code");
    await page.locator("input[name=code]").fill(inbox.get(target));
    const verified = page.waitForResponse((r) =>
      r.url().endsWith("/v1/auth/verify"),
    );
    await page.getByText("Verify and continue").click();
    assert.equal((await verified).status(), 200);
    await page.waitForURL(origin + "/account", {
      waitUntil: "domcontentloaded",
    });
  }
}
