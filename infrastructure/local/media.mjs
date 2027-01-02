import { readdirSync } from "node:fs";
import assert from "node:assert/strict";
import { profileFixture } from "./profile-fixture.mjs";
export async function checkMedia(options) {
  const { admin, worker, objects } = options;
  const { contexts, fan, artist, call, session, submit } = profileFixture(
    options,
    "media",
  );
  try {
    const user = await session(),
      staff = await session("moderator");
    const institution_id = (
      await admin.query(
        "select id from membership.institution where initials=$1",
        [options.initials ?? "LTU"],
      )
    ).rows[0].id;
    await call(
      user,
      fan,
      200,
      { version: 0, username: "MediaStar", institution_id },
      "PATCH",
    );
    const page = await user.newPage();
    page.setDefaultTimeout(12000);
    page.on("response", (r) => {
      if (r.status() >= 400) console.log(r.status(), new URL(r.url()).pathname);
    });
    const png = Buffer.from(
      await page.evaluate(() => {
        const c = document.createElement("canvas");
        c.width = c.height = 1200;
        c.getContext("2d").fillRect(0, 0, 1200, 1200);
        return c.toDataURL().split(",")[1];
      }),
      "base64",
    );
    const file = { name: "image.png", mimeType: "image/png", buffer: png };
    async function select(i) {
      await page.locator("input[type=file]").nth(i).setInputFiles(file);
      await page
        .getByText(i ? "Crop cover" : "Crop photo", { exact: true })
        .waitFor();
    }
    await page.goto("/account/edit");
    await select(0);
    await page.getByText("Crop photo",{exact:true}).click();
    await page.getByRole("button",{name:"Zoom in"}).click();
    const preview=page.locator("canvas.photo");
    await preview.scrollIntoViewIfNeeded();
    const box=await preview.boundingBox();
    await page.mouse.move(box.x+box.width/2,box.y+box.height/2);
    await page.mouse.down();
    await page.mouse.move(box.x+box.width/3,box.y+box.height/3);
    await page.mouse.up();
    await page.getByText("Apply crop").click();
    await preview.waitFor({state:"detached"});
    const saved = await submit(page, "Save changes", fan, 200, "PATCH");
    assert.ok(saved.picture_id);
    await call(staff, "media/" + saved.picture_id, 404);
    await call(staff, "admin/media/" + saved.picture_id, 404);
    await call(user, "me/media?kind=fan", 422, Buffer.from("invalid"));
    const replacement = await call(user, "me/media?kind=fan", 201, png);
    const updated = await call(
      user,
      fan,
      200,
      { version: saved.version, picture_id: replacement.id },
      "PATCH",
    );
    assert.equal(updated.picture_id, replacement.id);
    console.log("Fan photo privacy and replacement passed");
    const joined = await call(user, artist, 201, {
      version: updated.version,
      institution_id,
      details: { primary_genre: "Soul" },
    });
    await page.goto("/account/edit");
    await select(0);
    await select(1);
    assert.equal(await page.getByText(/for review/i).count(), 0);
    const active = await submit(page, "Save changes", artist, 200, "PATCH");
    const photo = { id: active.picture_id },
      cover = { id: active.cover_id };
    assert.ok(photo.id && cover.id && photo.id !== cover.id);
    await call(user, "admin/media", 403);
    const privateDraft = await call(user, "me/media?kind=artist", 201, png);
    await call(staff, "admin/media/" + privateDraft.id, 404);
    await call(user, "media/" + privateDraft.id, 404);
    const queue = await call(staff, "admin/media", 200);
    assert.ok(
      !queue.items.some(({ id }) => [photo.id, cover.id, privateDraft.id].includes(id)),
    );
    const review = await staff.newPage();
    await review.goto("/artists/" + joined.artist_id);
    await review.locator(".artistHero .heroCover").waitFor();
    const photoBox = await review.getByAltText("Artist photo").boundingBox();
    const coverBox = await review.getByAltText("Artist cover").boundingBox();
    const nameBox = await review.locator(".artistHero h1").boundingBox();
    assert(photoBox.x >= coverBox.x && photoBox.x + photoBox.width <= nameBox.x);
    assert(photoBox.y + photoBox.height <= coverBox.y + coverBox.height);
    for (const label of ["Artist photo", "Artist cover"])
      assert.equal(
        await review.getByAltText(label).evaluate(async (img) => {
          await img.decode();
          return img.naturalWidth;
        }),
        label === "Artist photo" ? 512 : 1200,
      );
    console.log("Direct artist photo and cover publication passed");
    const artwork = await call(user, "me/artwork", 201, png);
    const draft = privateDraft;
    const cancelled = await call(user, "me/media?kind=cover", 201, png);
    await call(user, "me/media/" + cancelled.id, 204, undefined, "DELETE");
    const count = (id) =>
      readdirSync(objects).filter((f) => f.includes(id)).length;
    assert.equal(count(artwork.id), 6);
    // Age released artwork alongside the orphan when the studio scenario has run.
    const attached = await admin.query(
      "update music.artwork a set created_at=now()-interval '25 hours' where exists(select from music.revision r where r.artwork=a.id) returning id",
    );
    for (const { id } of attached.rows) assert.equal(count(id), 6);
    for (const [table, id] of [
      ["profiles.media", draft.id],
      ["music.artwork", artwork.id],
    ])
      await admin.query(
        "update " +
          table +
          " set created_at=now()-interval '25 hours' where id=$1",
        [id],
      );
    await worker();
    for (const { id } of [artwork, draft, cancelled])
      assert.equal(count(id), 0, id);
    for (const { id } of attached.rows) assert.equal(count(id), 6);
    assert.equal(count(photo.id), 1);
    assert.equal(count(saved.picture_id), 0);
    assert.equal(count(replacement.id), 1);
    await call(
      user,
      artist,
      200,
      { version: active.version, cover_id: "" },
      "PATCH",
    );
    await call(user, "media/" + cover.id, 404);
    await call(user, "me", 202, undefined, "DELETE");
    await admin.query(
      "update identity.deletion set due_at=now() where account_id=(select id from identity.account where email='media@example.test')",
    );
    await worker();
    await worker();
    for (const id of [replacement.id, photo.id, cover.id])
      assert.equal(count(id), 0);
    assert.equal(
      (
        await admin.query(
          "select count(*)::int as remaining from profiles.media where id=any($1::uuid[])",
          [
            [
              saved.picture_id,
              replacement.id,
              photo.id,
              cover.id,
              draft.id,
              cancelled.id,
            ],
          ],
        )
      ).rows[0].remaining,
      0,
    );
    assert.equal(
      (
        await admin.query("select id from music.artwork where id=$1", [
          artwork.id,
        ])
      ).rowCount,
      0,
    );
    console.log("Media cancellation, expiry, retention and erasure passed");
  } finally {
    await Promise.all(contexts.map((c) => c.close()));
  }
}
