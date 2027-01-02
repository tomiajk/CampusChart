import assert from "node:assert/strict";
import { profileFixture } from "./profile-fixture.mjs";

export async function withCollaborator(options, run) {
  const { admin } = options;
  const { contexts, session, fan, artist, call, submit } = profileFixture(
    options,
    "credit",
  );
  try {
    const user = await session();
    const institution_id = (
      await admin.query(
        "select id from membership.institution where initials=$1",
        [options.initials ?? "LTU"],
      )
    ).rows[0].id;
    const profile = await call(
      user,
      fan,
      200,
      { version: 0, username: "CreditGuest", institution_id },
      "PATCH",
    );
    const { artist_id } = await call(user, artist, 201, {
      version: profile.version,
      institution_id,
      details: { primary_genre: "Soul" },
    });
    const guest = await user.newPage();
    guest.setDefaultTimeout(15000);
    await run({
      artist_id,
      async check({ page, path, read, button, mutate, id }) {
        const inbox = "me/music-invitations",
          answer = inbox + "/" + id;
        async function blocked() {
          const song = await read(path);
          assert.equal(
            song.credits.find((c) => c.artist === artist_id).accepted !== true,
            true,
          );
          const res = await page.request.post(
            options.origin + "/v1/" + path + "/submit",
            {
              headers: { Origin: options.origin, "X-CC-Request": "1" },
              data: { version: song.version, declaration: "v1" },
            },
          );
          assert.equal(res.status(), 409);
        }
        async function edit(expected) {
          await page.goto(options.origin + "/account/studio/" + id);
          await page
            .getByText("Credit 1 · " + expected, { exact: true })
            .waitFor();
          await button("Complete submission").click();
        }
        async function save() {
          await mutate("PATCH", path, () =>
            button("Review submission").click(),
          );
          await button("Submit release").waitFor();
          assert.ok(await button("Submit release").isDisabled());
        }
        async function respond(accept) {
          await guest.goto("/account/studio");
          await guest.getByRole("heading", { name: "Écho Transit" }).waitFor();
          await submit(
            guest,
            accept ? "Accept credit" : "Decline credit",
            answer,
            200,
          );
          await guest
            .getByText(accept ? "Credit accepted." : "Credit declined.", {
              exact: true,
            })
            .waitFor();
          assert.deepEqual(await call(user, inbox), []);
        }
        const [initial] = await call(user, inbox);
        assert.equal(initial.role, "primary");
        await call(user, path, 404);
        await blocked();
        await respond(false);
        await blocked();
        await edit("Declined");
        await button("Remove collaborator").click();
        await page.getByLabel("Collaborator artist ID").fill(artist_id);
        await button("Add collaborator").click();
        await save();
        const [replacement] = await call(user, inbox);
        assert.equal(replacement.role, "featured");
        await call(user, answer, 409, {
          version: initial.version,
          accept: true,
        });
        await respond(true);
        await call(user, answer, 409, {
          version: replacement.version,
          accept: true,
        });
        await edit("Accepted");
        await page.locator('[name="title"]').fill("Écho Transit II");
        await save();
        await blocked();
        const [next] = await call(user, inbox);
        await admin.query(
          "update music.credit set expires=now()-interval '1 minute' where song=$1 and artist=$2 and accepted is null",
          [id, artist_id],
        );
        assert.deepEqual(await call(user, inbox), []);
        await call(user, answer, 409, { version: next.version, accept: true });
        await edit("Expired");
        await page.locator('[name="title"]').fill("Écho Transit");
        await save();
        await respond(true);
        await page.goto(options.origin + "/account/studio/" + id);
        await button("Review submission").click();
        assert.equal(
          (await read(path)).credits.find((c) => c.artist === artist_id)
            .accepted,
          true,
        );
        console.log(
          "Registered credits, refusal, expiry, revision consent and acceptance passed",
        );
      },
    });
  } finally {
    await Promise.all(contexts.map((c) => c.close()));
  }
}
