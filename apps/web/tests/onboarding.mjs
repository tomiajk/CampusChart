import assert from "node:assert/strict";
import { fixtureServer } from "./fixture-server.mjs";
import next from "next";
import { chromium } from "playwright-core";
import { lifecycle } from "./lifecycle.mjs";
delete process.env.CC_API_ORIGIN;
const app = next({ dev: false });
await app.prepare();
const server = fixtureServer(app.getRequestHandler());
await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const origin = "http://127.0.0.1:" + server.address().port;
const picture = {
  name: "sample.png",
  mimeType: "image/png",
  buffer: Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
    "base64",
  ),
};
let browser;
try {
  browser = await chromium.launch({ channel: "chrome" });
  for (const [width, artist, google] of [
    [320, false, false],
    [390, true, false],
    [1280, false, true],
  ]) {
    const p = await browser.newPage({ viewport: { width, height: 840 } });
    p.setDefaultTimeout(10000);
    const button = (name) => p.getByRole("button", { name, exact: true });
    const fits = async () =>
      assert.equal(
        await p.evaluate(() => document.documentElement.scrollWidth),
        width,
      );
    const verify = async (heading) => {
      await p.getByRole("heading", { name: heading }).waitFor();
      await p.fill("[name=code]", "000000");
      const resend = p.locator(".resendCC");
      if (await resend.count()) {
        assert.equal((await resend.boundingBox()).y,(await p.locator(".changeCC").boundingBox()).y);
        assert.equal(await p.locator("[name=code]").evaluate(el=>getComputedStyle(el).outlineStyle),"none");
      }
      await button("Verify and continue").click();
      await p.locator("form").getByRole("alert").waitFor();
      await p.fill("[name=code]", await p.innerText(".demoCode b"));
      await button("Verify and continue").click();
    };
    await p.goto(origin);
    await p.getByRole("link", { name: "Sign up", exact: true }).click();
    await p.getByRole("heading", { name: "Sign up" }).waitFor();
    const browse = p.getByRole("link", { name: "Browse charts", exact: true });
    await browse.waitFor();
    assert.equal(await p.locator("main .browseCharts").count(),0);
    await button("Continue with Google")
      .locator('svg[aria-hidden="true"]')
      .waitFor();
    await fits();
    if (width === 320) {
      await button("Continue with Google").click();
      await browse.waitFor();
      await button("Ada · ada@example.com").click();
      await p.check("[value=artist]");
      await p.locator(".primary").click();
      await p.fill("[name=name]", "Discard me");
      assert.equal(await p.locator("header .browseCharts").count(), 1);
      await p.getByRole("link", { name: "CampusCharts", exact: true }).click();
      await p.getByRole("heading", { name: "Weekly charts" }).waitFor();
      assert.equal(
        await p.evaluate(() => localStorage.getItem("cc.preview.account")),
        null,
      );
      await p.getByRole("link", { name: "Sign up", exact: true }).click();
    }
    if (artist) await p.fill("[name=phone]", "08012345678");
    if (google) {
      await button("Continue with Google").click();
      await button("Ada · ada@example.com").click();
    } else {
      await p.fill("[name=contact]", "ada@example.com");
      await button("Get email code →").click();
      await verify("Verify your email");
    }
    if (artist) await verify("Verify your phone");
    await p.check(artist ? "[value=artist]" : "[value=fan]");
    await button("Continue →").click();
    await p.fill("[name=name]", "Ada");
    if (artist) await p.fill("[name=genre]", "Afrobeats");
    const picker = p.getByRole("searchbox");
    const gridHeight = () =>
      p.locator(".joinGrid").evaluate((node) => node.offsetHeight);
    const before = await gridHeight();
    await picker.click();
    await p.locator(".schoolList").waitFor();
    assert.equal(await gridHeight(), before);
    await picker.press("Escape");
    await p.locator(".schoolList").waitFor({ state: "hidden" });
    await picker.fill("obafemi");
    await picker.press("ArrowDown");
    await p.keyboard.press("Enter");
    assert.equal(await picker.inputValue(), "OAU");
    assert.equal(await gridHeight(), before);
    await button("Continue →").click();
    await button("← Back").click();
    assert.equal(await p.inputValue("[name=name]"), "Ada");
    await button("Continue →").click();
    if (artist) {
      await p.fill("[name=bio]", "Campus singer");
      await button("Open my artist account →").click();
    } else {
      await p.getByRole("checkbox").first().check();
      await button("See my campus chart →").click();
      await p.getByRole("heading", { name: "Weekly artist chart" }).waitFor();
      await p.getByRole("link", { name: "Following", exact: true }).click();
      await p.getByText("Artists you follow").waitFor();
      await p.getByRole("link", { name: "Account", exact: true }).click();
    }
    await p.getByRole("heading", { name: "Ada", exact: true }).waitFor();
    await fits();
    if (!artist) {
      await p.getByRole("button", { name: /Following/ }).click();
      await p.locator(".profileGrid section section a").first().waitFor();
      await button("Artist").click();
      await p.getByRole("heading", { name: "My music" }).waitFor();
      await button("Fan").click();
    }
    await p.getByRole("link", { name: "Edit profile" }).click();
    await p.fill("[name=name]", "Unsaved");
    await p.getByRole("link", { name: "Cancel" }).click();
    await p.getByRole("heading", { name: "Ada", exact: true }).waitFor();
    await p.getByRole("link", { name: "Edit profile" }).click();
    await p.getByLabel("Profile photo").setInputFiles(picture);
    await button("Crop photo").click();
    await button("Zoom in").click();
    await p.locator("canvas.photo").press("ArrowLeft");
    if (process.env.CC_SCREEN) await p.screenshot({path:".next/crop-"+width+".png"});
    await button("Apply crop").click();
    await button("Crop photo").waitFor();
    if (artist) await p.getByLabel("Cover image").setInputFiles(picture);
    await p.fill("[name=bio]", "New biography");
    if (artist) await p.fill("[name=genre]", "Soul");
    else await p.getByLabel("Campus status").selectOption("Alumni");
    await fits();
    await button("Save changes").click();
    await p.getByText("New biography").waitFor();
    await p.locator(".avatarCC img[src^='data:image/jpeg']").waitFor();
    if (process.env.CC_SCREEN) await p.screenshot({path:".next/profile-"+width+".png"});
    if (artist) await p.locator(".profileBackdrop img").waitFor();
    else {
      await p.locator(".recordCC").click();
      await p.getByText(/Sample recap based/).waitFor();
      assert.equal(await p.getByRole("progressbar").count(), 4);
    }
    await p.getByRole("link", { name: "Settings", exact: true }).click();
    const recovery = p
      .locator("summary")
      .filter({ hasText: "Sign-in & recovery" });
    await recovery.hover();
    assert.equal(
      await recovery.evaluate((node) => getComputedStyle(node).boxShadow),
      "none",
    );
    await recovery.click();
    assert(
      await p
        .locator(".settingsGroup details[open] .joinForm")
        .evaluateAll(
          (forms) =>
            forms.length > 0 &&
            forms.every(
              (form) =>
                form.getBoundingClientRect().right <=
                form.closest(".settingsGroup").getBoundingClientRect().right,
            ),
        ),
    );
    await recovery.click();
    await p.getByText("Privacy", { exact: true }).click();
    await p.getByLabel("Pause recent searches").check();
    if (artist) await p.getByLabel("Show artist bio").uncheck();
    await p.getByRole("link", { name: "Notification preferences" }).click();
    await p.getByRole("switch", { name: /Achievements/ }).uncheck();
    await p.getByRole("link", { name: "Account settings" }).click();
    await p.getByLabel("Reduce motion").check();
    await p.reload();
    await p.getByLabel("Reduce motion").waitFor();
    assert(await p.getByLabel("Reduce motion").isChecked());
    await p.getByRole("link", { name: "Notification preferences" }).click();
    assert(
      !(await p.getByRole("switch", { name: /Achievements/ }).isChecked()),
    );
    await p.getByRole("link", { name: "Account settings" }).click();
    await fits();
    await p.getByRole("link", { name: "My profile" }).click();
    if (artist) {
      await button("Public profile").click();
      assert.equal(
        await p.locator(".previewCC").getByText("New biography").count(),
        0,
      );
    }
    await button("Sign out").click();
    await p.getByRole("heading", { name: "Sign in" }).waitFor();
    if (google) {
      await button("Continue with Google").click();
      await button("Ada · ada@example.com").click();
    } else {
      await p.fill("[name=contact]", "ada@example.com");
      await button("Get email code →").click();
      await verify("Verify your email");
    }
    await p.getByRole("heading", { name: "Ada", exact: true }).waitFor();
    await button("Sign out").click();
    const recover = button("Recover account");
    const signup = p.locator(".accessHelp a");
    assert.equal((await recover.boundingBox()).y,(await signup.boundingBox()).y);
    assert.equal(await p.locator("header .browseCharts").count(),1);
    await fits();
    if (process.env.CC_SCREEN) await p.screenshot({path:".next/signin-"+width+".png"});
    await recover.click();
    if (artist) await p.getByLabel("Recovery phone").check();
    await p.fill("[name=target]", artist ? "08012345678" : "ada@example.com");
    await button("Send recovery code").click();
    if (artist) {
      await p.fill("[name=code]", await p.innerText(".demoCode b"));
      await p.fill("[name=new_email]", "new@example.com");
      await button("Verify phone").click();
      await p.getByText(/Verify your new email/).waitFor();
    }
    await fits();
    await p.fill("[name=code]", await p.innerText(".demoCode b"));
    await button("Recover and sign in").click();
    await p.getByRole("heading", { name: "Ada", exact: true }).waitFor();
    await p.close();
    console.log("Verified sample account at", width);
  }
  process.env.CC_API_ORIGIN = origin;
  const id = "00000000-0000-4000-8000-000000000001";
  for (const role of ["fan", "artist"]) {
    const p = await browser.newPage();
    p.setDefaultTimeout(10000);
    const body = {
      version: 0,
      role: "fan",
      username: "",
      suspended: false,
      institution_id: "",
      details: {},
    };
    let owner,
      conflict = true,
      revoked = false;
    let uploaded = false;
    let created = false,
      followed = false;
    await p.route("**/v1/**", async (route) => {
      const req = route.request();
      const path = new URL(req.url()).pathname.slice(4);
      const respond = (json, status = 200) => route.fulfill({ status, json });
      if (req.method() !== "GET")
        assert.equal(req.headers()["x-cc-request"], "1");
      if (path === "capabilities")
        return respond({
          capabilities: [
            "identity.signup",
            "profiles.media",
            "identity.email",
            "profiles.artist",
            "profiles.fan",
            "institutions.membership",
            "engagement.institution_follows",
          ],
        });
      if (path === "auth/challenges") return respond({ challenge_id: id }, 202);
      if (path === "auth/verify")
        return respond({ proof: "test", next: "factor" }, 202);
      if (path === "auth/continue") {
        if (role === "artist" && req.postDataJSON().factor)
          return respond(
            {
              code: "device_limit",
              proof: "second",
              sessions: [
                { id, device: "Old phone", last_used: "2026-12-19T00:00:00Z" },
              ],
            },
            409,
          );
        if (role === "artist")
          assert.deepEqual(req.postDataJSON(), {
            proof: "second",
            replace: id,
          });
        return respond({ account_id: id, session_id: id });
      }
      if (path === "institutions")
        return respond({
          items: [{ id, name: "Fixture University", initials: "TEST" }],
          next_cursor: "",
        });
      if (path.endsWith("/highlights"))
        return respond({
          sections: {
            directory: [{ id, kind: "artist", name: "Fixture Artist" }],
          },
        });
      if (path === "me/media" && req.method() === "GET")
        return respond({
          items:
            uploaded && role === "artist"
              ? [{ id, kind: role, state: "approved" }]
              : [],
          next_cursor: "",
        });
      if (path === "me/media") {
        assert.equal(req.headers()["content-type"], "image/png");
        assert.deepEqual(req.postDataBuffer(), picture.buffer);
        assert.equal(new URL(req.url()).searchParams.get("kind"), role);
        uploaded = true;
        return respond({ id }, 201);
      }
      if (path === "me/media/" + id)
        return route.fulfill({
          contentType: "image/png",
          body: picture.buffer,
        });
      if (path === "me/sessions")
        return respond([
          {
            id,
            device: "Old phone",
            current: false,
            last_used: "2026-12-19T00:00:00Z",
          },
        ]);
      if (path === "me/sessions/" + id && req.method() === "DELETE") {
        revoked = true;
        return route.fulfill({ status: 204 });
      }
      if (path === "me/notification-preferences")
        return respond({ version: 1, inbox: {} });
      if (path === "me/role" && req.method() === "GET")
        return respond({ role: owner ? role : "fan" });
      if (path === "me/profiles/fan" && req.method() === "GET")
        return respond(owner ? { ...owner, role: "fan" } : body);
      if (owner && path === "me/profiles/" + role) {
        if (req.method() === "GET") return respond(owner);
        assert.equal(req.method(), "PATCH");
        const edit = req.postDataJSON();
        assert.equal(edit.version, 1);
        assert.equal(edit.picture_id, id);
        assert(!("institution_id" in edit));
        if (conflict) {
          conflict = false;
          return respond({}, 409);
        }
        owner = { ...owner, ...edit, version: 2 };
        return respond(owner);
      }
      if (path === "me/profiles/" + role) {
        assert.equal(req.method(), role === "fan" ? "PATCH" : "POST");
        const data = req.postDataJSON();
        assert.equal(data.version, 0);
        assert.equal(data.institution_id, id);
        created = true;
        owner = { ...body, ...data, version: 1, role };
        return respond(
          { ...body, ...data, version: 1, role },
          role === "artist" ? 201 : 200,
        );
      }
      if (path === "me/library/follow/artist/" + id) {
        followed = true;
        return route.fulfill({ status: 204 });
      }
      return respond({}, 404);
    });
    await p.goto(origin + "/sign-up");
    await p.fill("[name=contact]", "sample@example.com");
    await p.getByText("Get email code", { exact: false }).click();
    await p.fill("[name=code]", "012345");
    await p.getByText("Verify and continue").click();
    await p.getByText("Two-step verification").waitFor();
    await p.fill("[name=code]", "123456");
    await p.getByText("Verify and continue").click();
    if (role === "artist") {
      await p.getByRole("radio", { name: /Old phone/ }).check();
      await p.getByRole("button", { name: "Replace selected device" }).click();
    }
    await p.check("[value=" + role + "]");
    await p.locator(".primary").click();
    await p.fill("[name=name]", "Fixture");
    await p.getByRole("searchbox").click();
    await p.locator(".schoolList button").first().click();
    if (role === "artist") await p.fill("[name=genre]", "Soul");
    await p.locator(".primary").click();
    if (role === "fan") await p.getByRole("checkbox").check();
    await p.locator(".primary").click();
    await p.getByText("Your profile is ready.").waitFor();
    assert(created);
    assert.equal(followed, role === "fan");
    await p.getByRole("link", { name: "Edit profile" }).click();
    await p.fill("[name=name]", "Updated");
    await p.getByLabel("Profile photo").setInputFiles(picture);
    await p.getByRole("button", { name: "Crop photo" }).click();
    await p.getByRole("button", { name: "Cancel crop" }).click();
    const save = p.getByRole("button", { name: "Save changes" });
    assert.equal(await p.getByText(/for review/i).count(), 0);
    await save.click();
    await p.locator("form [role=alert]").waitFor();
    assert.equal(owner.username, "Fixture");
    await save.click();
    await p.getByRole("heading", { name: "Updated" }).waitFor();
    await p.getByRole("link", { name: "Settings", exact: true }).click();
    await p.getByText("Active sessions").click();
    p.once("dialog", (dialog) => dialog.accept());
    await p.getByRole("button", { name: "Sign out device" }).click();
    await p
      .getByText("Old phone", { exact: false })
      .waitFor({ state: "detached" });
    assert(revoked);
    await p.close();
    console.log("Verified configured onboarding with local fixture", role);
  }
  await lifecycle(browser, origin, id);
} catch (e) {
  console.error(e);
  process.exitCode = 1;
} finally {
  await browser?.close();
  server.close();
  await app.close();
}
