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
    await page.getByRole("button", { name: "Save changes" }).click();
    await page.getByText("Send new images for review before saving.").waitFor();
    const photo = await submit(
      page,
      "Send photo for review",
      "me/media?kind=artist",
      201,
    );
    await select(1);
    const cover = await submit(
      page,
      "Send cover for review",
      "me/media?kind=cover",
      201,
    );
    await call(
      user,
      artist,
      422,
      { version: joined.version, picture_id: photo.id },
      "PATCH",
    );
    await call(user, "media/" + photo.id, 404);
    await call(user, "admin/media", 403);
    const review = await staff.newPage();
    await review.goto("/staff/media");
    for (const [label, id] of [
      ["photo", photo.id],
      ["cover", cover.id],
    ]) {
      const form = review
        .locator("form")
        .filter({ hasText: "Approve " + label });
      await form.locator("input").fill("CASE-1920");
      await submit(
        review,
        "Approve " + label,
        "admin/media/" + id + "/approve",
        204,
      );
    }
    await call(user, "media/" + photo.id, 404);
    await page.reload();
    for (const label of ["photo", "cover"])
      await page.getByText("Use " + label, { exact: true }).click();
    const active = await submit(page, "Save changes", artist, 200, "PATCH");
    assert.equal(active.picture_id, photo.id);
    assert.equal(active.cover_id, cover.id);
    await review.goto("/artists/" + joined.artist_id);
    for (const label of ["Artist photo", "Artist cover"])
      assert.equal(
        await review.getByAltText(label).evaluate(async (img) => {
          await img.decode();
          return img.naturalWidth;
        }),
        label === "Artist photo" ? 512 : 1200,
      );
    console.log("Artist approval and publication passed");
    const artwork = await call(user, "me/artwork", 201, png);
    const draft = await call(user, "me/media?kind=artist", 201, png);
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
