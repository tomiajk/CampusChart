import assert from "node:assert/strict";
import { profileFixture } from "./profile-fixture.mjs";

export async function checkArtistAdmin(options) {
  const { admin } = options;
  const { contexts, fan, artist, call, session, submit } = profileFixture(
    options,
    "artist-admin",
  );
  try {
    const owner = await session(),
      first = await session("moderator"),
      second = await session("moderator"),
      other = await session("music");
    const institution_id = (
      await admin.query(
        "select id from membership.institution where initials='LTU'",
      )
    ).rows[0].id;
    const profile = await call(
      owner,
      fan,
      200,
      { version: 0, username: "ArtistReview", institution_id },
      "PATCH",
    );
    const { artist_id: id } = await call(owner, artist, 201, {
      version: profile.version,
      institution_id,
      details: { primary_genre: "Soul" },
    });
    const path = "admin/artists/" + id,
      publicPath = "artists/" + id;
    await call(owner, path, 403);
    await call(other, path, 403);
    const a = await first.newPage(),
      b = await second.newPage();
    async function load(page) {
      await page.goto("/staff/artists");
      await page.getByLabel("Artist ID").fill(id);
      const data = await submit(page, "Load artist", path, 200, "GET");
      assert.deepEqual(Object.keys(data).sort(), [
        "artist_verified",
        "official_institution",
        "suspended",
        "version",
      ]);
      await page
        .getByText("Version " + data.version, { exact: true })
        .waitFor();
    }
    async function act(
      page,
      name,
      status = 204,
      approval = "",
      reason = "CASE-1921",
    ) {
      const form = page
        .locator("form")
        .filter({ has: page.getByRole("button", { name, exact: true }) });
      await form.locator("input[name=reference]").fill(reason);
      if (approval) await form.locator("input[name=approval]").fill(approval);
      await submit(page, name, path, status, "PATCH");
      if (status === 409) await page.getByText(/version or approval/).waitFor();
      if (status === 204) {
        const state = await call(first, path);
        await page
          .getByText("Version " + state.version, { exact: true })
          .waitFor();
      }
    }
    await load(a);
    await load(b);
    await act(a, "Verify artist");
    await act(b, "Mark official institution", 409);
    await act(a, "Mark official institution");
    const flags = await call(owner, publicPath);
    assert.equal(flags.artist_verified, true);
    assert.equal(flags.official_institution, true);
    await act(a, "Remove verification");
    await act(a, "Remove official status");
    const cleared = await call(owner, publicPath);
    assert.equal(cleared.artist_verified, false);
    assert.equal(cleared.official_institution, false);
    console.log(
      "Artist role boundaries, stale edits and public designations passed",
    );
    const suspend = "Submit suspension";
    await act(a, suspend, 202);
    const approval = await a.locator("code").innerText();
    await call(owner, publicPath);
    await act(a, suspend, 409, approval);
    await load(b);
    await act(b, suspend, 409, approval, "CASE-OTHER");
    await call(owner, publicPath);
    await load(b);
    await act(b, suspend, 204, approval);
    await call(owner, publicPath, 404);
    assert.equal((await call(first, path)).suspended, true);
    await act(b, "Reinstate artist");
    await call(owner, publicPath);
    await load(a);
    await act(a, suspend, 409, approval);
    assert.equal((await call(first, path)).suspended, false);
    const audit = await admin.query(
      "select outcome from staff.audit where target=$1 and operation like '%/admin/artists%' and reason='CASE-1921'",
      [id],
    );
    for (const code of [202, 409, 204])
      assert.ok(audit.rows.some((row) => row.outcome === code));
    console.log(
      "Independent suspension, visibility, reinstatement, replay denial and audit passed",
    );
  } finally {
    await Promise.all(contexts.map((c) => c.close()));
  }
}
