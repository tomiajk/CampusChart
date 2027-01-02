import assert from "node:assert/strict";
import { fixtureServer } from "./fixture-server.mjs";
import next from "next";
import { chromium } from "playwright-core";
delete process.env.CC_API_ORIGIN;
const app = next({ dev: false });
await app.prepare();
const server = fixtureServer(app.getRequestHandler());
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const origin = "http://127.0.0.1:" + server.address().port;
const browser = await chromium.launch({ channel: "chrome" });
try {
  for (const width of [320, 390, 1280]) {
    const sample = width !== 1280;
    const p = await browser.newPage({ viewport: { width, height: 850 } });
    p.setDefaultTimeout(10000);
    const click = (name) =>
      p.getByRole("button", { name, exact: true }).click();
    const link = (name) => p.getByRole("link", { name, exact: true }).click();
    const fits = async () =>
      assert.equal(
        await p.evaluate(() => document.documentElement.scrollWidth),
        width,
      );

    const id = "00000000-0000-4000-8000-000000000011";
    let row,
      conflict = true;
    if (sample) {
      await p.goto(origin);
      await p.evaluate(() =>
        localStorage.setItem(
          "cc.preview.account",
          JSON.stringify({
            active: true,
            email: "fan@example.com",
            google: false,
            name: "Ada",
            role: "fan",
            campus: "OAU",
            genre: "",
            bio: "",
          }),
        ),
      );
      await p.goto(origin + "/account/studio");
      await p.waitForURL(origin + "/account");
      await click("Artist");
    } else {
      process.env.CC_API_ORIGIN = origin;
      await p.route("**/v1/**", async (route) => {
        const req = route.request();
        const path = new URL(req.url()).pathname.slice(4);
        const respond = (json, status = 200) => route.fulfill({ json, status });
        if (req.method() !== "GET")
          assert.equal(req.headers()["x-cc-request"], "1");
        if (path === "me/role") return respond({ role: "artist" });
        if (path.startsWith("me/profiles/"))
          return respond({
            role: path.endsWith("artist") ? "artist" : "fan",
            version: 1,
            username: "Ada",
            artist_id: id,
            suspended: false,
            institution_id: id,
          });
        if (path === "music/terms")
          return respond([
            { id: 2, name: "Soul", kind: "genre", retired: false },
            { id: 10, name: "English", kind: "language", retired: false },
          ]);
        if (path === "me/artwork") {
          assert.equal(req.headers()["content-type"], "image/png");
          assert.ok(req.postDataBuffer().length > 100);
          return respond({ id }, 201);
        }
        if (path === "me/songs") {
          if (req.method() === "GET") return respond(row ? [row] : []);
          const data = req.postDataJSON();
          assert.equal(data.metadata.artwork_id, id);
          assert.match(data.request_id, /^[0-9a-f-]{36}$/);
          row = {
            id,
            version: 1,
            metadata: data.metadata,
            head: 1,
            archived: false,
            published: null,
            submissions: [],
            credits: [],
          };
          return respond({ id, version: 1 }, 201);
        }
        if (path === "me/songs/" + id + "/links") return respond([]);
        if (path === "me/songs/" + id && req.method() === "GET")
          return respond(row);
        const body = req.postDataJSON();
        if (path === "me/songs/" + id) {
          assert.equal(body.version, row.version);
          assert.equal(body.metadata.artwork_id, id);
          if (conflict) {
            conflict = false;
            return respond({}, 409);
          }
          row = { ...row, metadata: body.metadata, head: 2, version: 2 };
          return respond({ id, version: 2 });
        }
        if (
          path === "me/songs/" + id + "/archive" ||
          path === "me/songs/" + id + "/restore"
        ) {
          assert.equal(body.version, row.version);
          row.archived = path.endsWith("/archive");
          row.version++;
          return respond({ id, version: row.version });
        }
        if (path === "me/songs/" + id + "/submit") {
          assert.deepEqual(body, { version: 2, declaration: "v1" });
          row = {
            ...row,
            version: 3,
            submissions: [{ id, revision: 2, state: "submitted" }],
          };
          return respond({ id, version: 3 });
        }
        if (path === "me/submissions/" + id + "/withdraw") {
          assert.equal(body.version, 3);
          row.version = 4;
          row.submissions[0].state = "withdrawn";
          return respond({ id, version: 4 });
        }
        return respond({}, 404);
      });
      await p.route("**/v1/me/songs?*", (route) =>
        route.fulfill({ status: 503, json: {} }), { times: 1 });
      await p.goto(origin + "/account");
      await click("Retry song list");
      await p.getByText(/Add your first song/).waitFor();
      assert.equal(await p.getByRole("link", { name: /Link a track/ }).count(), 0);
    }
    await link("Artist studio ↗");
    if (width === 320) {
      await p.getByRole("link", { name: /Add song/ }).click();
      await click("Enter details without a link");
      await p.fill("[name=title]", "First draft");
      await click("Save draft");
      await p.getByText("Draft", { exact: true }).waitFor();
      await p.reload();
      await p.getByRole("heading", { name: "First draft" }).waitFor();
      await p.goto(origin + "/account/studio");
    }
    await p.getByRole("link", { name: /Add song/ }).click();
    if (width === 390) {
      await p.getByText("From connected accounts").click();
      await p.getByRole("button", { name: /Night Bus · Sample/ }).click();
      await click("Confirm link");
      await p.getByText("Sample account match").waitFor();
    } else if (sample) {
      await p.fill("[name=url]", "https://youtu.be/abcdefghijk");
      await click("Preview link");
      await p.getByRole("checkbox").check();
      await click("Link version");
      await p.getByText("Ownership pending").waitFor();
    }
    await click("Enter song details");
    if (width === 390)
      assert.equal(await p.inputValue("[name=title]"), "Night Bus");
    if (!sample) {
      const image = await p.evaluate(() => {
        const canvas = document.createElement("canvas");
        canvas.width = canvas.height = 1000;
        return canvas.toDataURL().split(",")[1];
      });
      await p.locator("input[type=file]").setInputFiles({
        name: "square.png",
        mimeType: "image/png",
        buffer: Buffer.from(image, "base64"),
      });
      await p.getByText(/Artwork attached/).waitFor();
    }
    await p.fill("[name=title]", "Daybreak");
    await fits();
    await click("Save draft");
    await p.getByText("Draft", { exact: true }).waitFor();
    await p.reload();
    await click("Complete submission");
    await p.selectOption("[name=genre]", "2");
    await p.selectOption("[name=language]", "10");
    await p.fill("[name=date]", "2026-11-01");
    await click("Review submission");
    if (!sample) {
      await p.locator(".studioCC [role=alert]").waitFor();
      await click("Review submission");
    }
    const submit = async () => {
      await p.getByRole("checkbox").check();
      await click("Submit release");
      await p.getByText("In review", { exact: true }).waitFor();
    };
    await submit();
    await fits();
    if (sample) {
      await click("Preview review");
      await click("Request changes");
      await click("Edit and resubmit");
      await click("Review submission");
      await submit();
      await click("Preview review");
      await click("Approve and publish");
      await p.getByText("Published", { exact: true }).waitFor();
      const releasePath = new URL(p.url()).pathname;
      await p.locator(".noticeBell").click();
      await p
        .locator(".noticeOpen")
        .filter({ hasText: "Release published" })
        .filter({ hasText: "Daybreak" })
        .click();
      await p.waitForURL(origin + releasePath);
      await click("Edit release");
      await p.fill("[name=title]", "Unpublished");
      await click("Save draft");
      await p.getByText("Public preview · Daybreak").waitFor();
      await p.goto(origin + "/account");
      await click("Public profile");
      const preview = p.locator(".previewCC");
      await preview.getByText(/Daybreak/).waitFor();
      assert(!/Unpublished/.test(await preview.innerText()));
      const published = preview
        .locator(".lineCC")
        .filter({ hasText: "Daybreak" });
      assert.equal(
        (await published.innerText()).includes("YouTube"),
        width === 390,
      );
      await p.getByRole("link", { name: /Unpublished/ }).click();
      p.once("dialog", (d) => d.accept());
      await click("Archive");
      await click("Restore as draft");
      await p.getByText("Draft", { exact: true }).waitFor();
    } else {
      assert.equal(await p.getByText("Preview review").count(), 0);
      await click("Withdraw");
      await p.getByText("Draft", { exact: true }).waitFor();
      assert.equal(row.version, 4);
      row = {
        ...row,
        version: 5,
        published: 2,
        submissions: [{ id, revision: 2, state: "published" }],
      };
      await p.reload();
      p.on("dialog", (dialog) => dialog.accept());
      await click("Archive");
      await click("Restore published release");
      await p.getByText("Published", { exact: true }).waitFor();
      assert.equal(row.version, 7);
      assert.equal(row.archived, false);
    }
    console.log("Verified studio at", width);
    await p.close();
  }
} finally {
  await browser.close();
  server.close();
  await app.close();
}
