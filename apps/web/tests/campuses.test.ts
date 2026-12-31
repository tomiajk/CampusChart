import test from "node:test";
import assert from "node:assert/strict";
import {
  label,
  preview,
  winners,
  schools,
  ranks,
} from "../src/features/campuses/sample";
import { returnPath } from "../src/features/campuses/model";
import { campus, history } from "../src/features/charts/history";
import { campusHighlights, listCampuses } from "../src/services/campuses";
test("local ranks, chart gaps and champions agree with campus snapshots", () => {
  for (const { id } of schools) {
    const c = preview(id)!;
    assert.equal(c.artists.length, 3);
    assert.equal(c.songs.length, 3);
    for (const r of [...c.artists, ...c.songs, ...c.releases, ...c.rising])
      assert.equal(campus(r.tile!), id);
    assert.equal(
      c.spotlight!.wins,
      history(c.artists[0].tile!, null, 0, true).filter((n) => n === 1).length,
    );
    for (const p of [0, 1, 2]) {
      const rows = winners(id, p);
      assert.equal(rows.length, p === 2 ? 3 : 11);
      for (const w of rows) {
        assert.equal(w.artist.position, 1);
        assert.equal(w.song.id, ranks(id, 1, p, w.offset)[0].id);
      }
    }
  }
  assert.equal(preview("unknown"), null);
  assert.equal(returnPath("//external.example"), "/campuses");
  assert.equal(returnPath("/explore?q=OAU"), "/explore?q=OAU");
});
test("independent directory fallback and restricted placements", async (t) => {
  process.env.CC_API_ORIGIN = "http://localhost";
  const id = "00000000-0000-4000-8000-000000000001";
  const school = { id, initials: "TEST", name: "Fixture", state: "Lagos" };
  const request = t.mock.method(global, "fetch", async (url: URL) => {
    if (url.pathname.endsWith("highlights"))
      return new Response(null, { status: 404 });
    if (url.pathname.endsWith(id)) return Response.json(school);
    assert.equal(url.search, "?q=a%26b&cursor=next");
    return Response.json({ items: [school], next_cursor: "" });
  });
  assert.equal(await campusHighlights("FUTA"), null);
  assert.equal(request.mock.callCount(), 0);
  assert.equal((await listCampuses("a&b", "next"))?.items.length, 1);
  assert.equal((await campusHighlights(id))?.unavailable, true);
  request.mock.mockImplementation(async () =>
    Response.json({
      institution: school,
      sections: {
        weekly_artist: [
          {
            kind: "artist",
            name: null,
            id: null,
            restricted: true,
            position: 1,
          },
          { kind: "artist", name: "Allowed", id, position: 2, edition: id },
        ],
      },
    }),
  );
  assert.deepEqual(
    (await campusHighlights(id))?.artists.map((a) => a.position),
    [2],
  );
  await assert.rejects(
    campusHighlights("00000000-0000-4000-8000-000000000002"),
  );
});

test("sample edition labels use stable UTC ranges across calendar boundaries", () => {
  assert.equal(label(0, 0), "14–20 Dec 2026");
  assert.equal(label(0, 2), "30 Nov–6 Dec 2026");
  assert.equal(label(0, 50), "29 Dec 2025–4 Jan 2026");
  assert.equal(label(1, 3), "Sept 2026");
  assert.equal(label(2, 1), "2025");
});
