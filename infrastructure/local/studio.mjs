import assert from "node:assert/strict";
import { profileLinks, platformVersions } from "./providers.mjs";
import { createHmac, randomBytes } from "node:crypto";
import { setTimeout as wait } from "node:timers/promises";

export async function seedSession(db, key, token, id) {
  const digest = createHmac("sha256", Buffer.from(key, "base64"))
    .update("__Host-cc-access\0" + token)
    .digest();
  await db.query(
    "INSERT INTO identity.session(account_id,access_hash,refresh_hash,device,fresh_until,authenticator_until) VALUES($1,$2,$3,'local test',now()+interval '5 minutes',now()+interval '5 minutes')",
    [id, digest, randomBytes(32)],
  );
}
// Match the Go integration fixture for a separate, recently authenticated
// reviewer. Staff login, capability checks, audit and decisions still use HTTP.
export async function seedReviewer(
  db,
  key,
  token,
  name = "reviewer",
  roles = ["music", "integrations"],
) {
  const {
    rows: [{ id }],
  } = await db.query(
    "INSERT INTO identity.account(email,staff,factor) VALUES($2,true,$1) RETURNING id",
    [randomBytes(32), name + "@example.test"],
  );
  await seedSession(db, key, token, id);
  await db.query(
    "INSERT INTO staff.principal(account,environment) VALUES($1,'staging')",
    [id],
  );
  await db.query(
    "INSERT INTO staff.entitlement(account,role,scope) SELECT $1,unnest($2::text[]),'*'",
    [id, roles],
  );
}
export async function checkStudio({
  page,
  browser,
  origin,
  reviewer,
  worker,
  collaborator,
  verificationCode,
  catalogueOnly = false,
}) {
  const staff = await browser.newContext({
    ignoreHTTPSErrors: true,
    baseURL: origin,
  });
  await staff.addCookies([
    {
      url: origin,
      name: "__Host-cc-access",
      value: reviewer,
      httpOnly: true,
      secure: true,
      sameSite: "Lax",
    },
  ]);
  const headers = {
    Origin: origin,
    "X-CC-Request": "1",
    "X-CC-Reason": "local-release",
  };
  async function review(path, data, status = 200) {
    const res = await staff.request.fetch("/v1/staff/" + path, {
      method: data ? "POST" : "GET",
      headers,
      data,
    });
    assert.equal(res.status(), status, path);
    if (status !== 204 && !path.endsWith("/artwork")) return res.json();
  }
  await review("session", {}, 204);
  const root = origin + "/account/studio";
  const button = (name) => page.getByRole("button", { name, exact: true });
  const input = (name) => page.locator('[name="' + name + '"]');
  const mutate = async (method, suffix, action, status = 200) => {
    const pending = page.waitForResponse(
      (r) => r.request().method() === method && r.url().endsWith(suffix),
    );
    await action();
    const response = await pending;
    assert.equal(response.status(), status, suffix);
    if (status !== 204) return response.json();
  };
  const read = async (path, status = 200) => {
    const r = await page.request.get(origin + "/v1/" + path);
    assert.equal(r.status(), status, path);
    if (status === 200) return r.json();
  };
  page.setDefaultTimeout(25000);
  page.on("dialog", (dialog) => dialog.accept());
  if (!catalogueOnly)
    await profileLinks({
      page,
      origin,
      read,
      mutate,
      button,
      verificationCode,
    });
  await page.goto(root, { waitUntil: "domcontentloaded" });
  const create = async (title) => {
    await page.locator('a[href="/account/studio/new"]').first().click();
    await button("Enter song details").click();
    await input("title").fill(title);
    const { id } = await mutate(
      "POST",
      "/me/songs",
      () => button("Save draft").click(),
      201,
    );
    await page.waitForURL(root + "/" + id);
    await button("Complete submission").waitFor();
    return id;
  };
  const id = await create("Test recording");
  const path = "me/songs/" + id;
  await page.reload({ waitUntil: "domcontentloaded" });
  await button("Complete submission").click();
  await input("title").fill("Écho Transit");
  await input("genre").selectOption({ label: "Soul" });
  await input("language").selectOption({ label: "English" });
  await input("date").fill("2025-09-01");
  await input("copyright").fill("Local Artist");
  await page.getByLabel("Collaborator artist ID").fill(collaborator.artist_id);
  await page.getByLabel("Credit role").selectOption("primary");
  await button("Add collaborator").click();
  const png = await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 1024;
    const context = canvas.getContext("2d");
    context.fillStyle = "#3c176f";
    context.fillRect(0, 0, 1024, 1024);
    return canvas.toDataURL().split(",")[1];
  });
  await mutate(
    "POST",
    "/me/artwork",
    () =>
      page.locator("input[type=file]").setInputFiles({
        name: "fixture.png",
        mimeType: "image/png",
        buffer: Buffer.from(png, "base64"),
      }),
    201,
  );
  await page.getByText("Artwork attached.", { exact: false }).waitFor();
  await mutate("PATCH", path, () => button("Review submission").click());
  const edited = await read(path);
  assert.equal(edited.metadata.title, "Écho Transit");
  assert.ok(edited.metadata.artwork_id);
  await collaborator.check({ page, path, read, button, mutate, id });
  const submit = async () => {
    await page.locator(".releaseBox input[type=checkbox]").check();
    return mutate("POST", path + "/submit", () =>
      button("Submit release").click(),
    );
  };
  await submit();
  await mutate("POST", "/withdraw", () => button("Withdraw").click());
  assert.equal((await read(path)).submissions[0].state, "withdrawn");
  const providers = platformVersions({
    page,
    browser,
    origin,
    read,
    mutate,
    button,
    review,
    worker,
    id,
  });
  if (!catalogueOnly) await providers.beforePublication();
  const publicPath = "songs/" + id;
  await read(publicPath, 404);
  async function schedule(delay) {
    await button("Review submission").click();
    const { submission_id, version } = await submit();
    const route = "submissions/" + submission_id;
    const denied = await page.request.get(origin + "/v1/staff/" + route);
    assert.equal(denied.status(), 403);
    assert.equal(
      (
        await page.request.get(origin + "/v1/staff/" + route + "/artwork")
      ).status(),
      403,
    );
    const preview = await review(route);
    assert.equal(preview.version, version);
    assert.equal(preview.metadata.title, edited.metadata.title);
    if (delay === 600000) {
      const desk = await staff.newPage();
      await desk.goto("/staff/submissions");
      await desk
        .locator(".staffNote")
        .filter({ hasText: submission_id })
        .getByRole("button", { name: "Inspect submission" })
        .click();
      await desk
        .getByText("Local Artist · Artist not verified", { exact: true })
        .waitFor();
      const start = desk.locator("form").filter({ hasText: "Start review" });
      await start.locator('input[name="reference"]').fill("CASE-2008");
      await start.getByRole("button", { name: "Start review" }).click();
      await desk.getByText("Review started.", { exact: true }).waitFor();
      assert.ok(await desk.locator('option[value="schedule"]').isDisabled());
      await desk.getByRole("button", { name: "Inspect 512px" }).click();
      const cover = desk.getByAltText("Cover for " + edited.metadata.title);
      await cover.waitFor();
      await cover.evaluate((image) => image.decode());
      await desk.locator('select[name="choice"]').selectOption("schedule");
      // The reviewer enters Lagos wall time (UTC+1).
      const at = new Date(Date.now() + delay + 3600000)
        .toISOString()
        .slice(0, 16);
      await desk.locator('input[name="publish_at"]').fill(at);
      await desk.locator('input[name="reference"]').fill("CASE-2008");
      const [res] = await Promise.all([
        desk.waitForResponse(
          (r) =>
            r.url().endsWith("/" + route + "/decisions") &&
            r.request().method() === "POST",
        ),
        desk.getByRole("button", { name: "Confirm decision" }).click(),
      ]);
      assert.equal(res.status(), 200);
      assert.equal((await read(path)).submissions[0].state, "scheduled");
      await desk.close();
      console.log("Staff artwork inspection and scheduled approval passed");
      return Date.parse(at + "+01:00");
    }
    await review(route + "/artwork");
    const started = await review(route + "/start", { version });
    const publish_at = new Date(Date.now() + delay).toISOString();
    await review(route + "/decisions", {
      version: started.version,
      decision: "approve",
      publish_at,
    });
    assert.equal((await read(path)).submissions[0].state, "scheduled");
    return Date.parse(publish_at);
  }
  const artURL = origin + "/v1/" + publicPath + "/artwork?size=";
  await schedule(600000);
  assert.equal((await page.request.get(artURL + 64)).status(), 404);
  await page.reload({ waitUntil: "domcontentloaded" });
  await mutate("POST", "/cancel", () => button("Cancel schedule").click());
  assert.equal((await read(path)).submissions[0].state, "cancelled");
  const due = await schedule(3500);
  await read(publicPath, 404);
  await wait(Math.max(0, due - Date.now() + 200));
  await worker();
  const release = await read(publicPath);
  assert.ok(
    release.credits.some(
      (c) =>
        c.artist_id === collaborator.artist_id &&
        c.role === "featured" &&
        c.name === "CreditGuest",
    ),
  );
  assert.equal(release.metadata.title, edited.metadata.title);
  assert.ok(!("copyright_owner" in release.metadata));
  for (const size of [64, 128, 256, 512, 1024]) {
    const image = await page.request.get(artURL + size);
    assert.equal(image.status(), 200);
    assert.equal(image.headers()["content-type"], "image/jpeg");
    assert.deepEqual(
      await page.evaluate(async (url) => {
        const img = new Image();
        img.src = url;
        await img.decode();
        return [img.naturalWidth, img.naturalHeight];
      }, artURL + size),
      [size, size],
    );
  }
  const originalCover = await (await page.request.get(artURL + 64)).body();
  await page.reload({ waitUntil: "domcontentloaded" });
  await mutate("POST", "/archive", () => button("Archive").click());
  await read(publicPath, 404);
  assert.equal((await page.request.get(artURL + 64)).status(), 404);
  await mutate("POST", "/restore", () =>
    button("Restore published release").click(),
  );
  assert.equal((await read(publicPath)).id, id);
  assert.deepEqual(
    await (await page.request.get(artURL + 64)).body(),
    originalCover,
  );
  if (!catalogueOnly) await providers.afterPublication();
  await page.goto(root, { waitUntil: "domcontentloaded" });
  const discard = await create("Discarded draft");
  if (!catalogueOnly) await providers.conflict(discard);
  await mutate(
    "DELETE",
    "me/songs/" + discard,
    () => button("Delete draft").click(),
    204,
  );
  await page.waitForURL(root);
  assert.ok(!(await read("me/songs")).some((item) => item.id === discard));
  await staff.close();
  console.log("Studio release lifecycle passed");
  return id;
}
