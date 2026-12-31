import assert from "node:assert/strict";
import test from "node:test";
import { sampleMedals } from "../src/features/medals/sample";
import { sample } from "../src/features/charts/sample";
import { selection } from "../src/features/charts/selection";
import { publicMedals } from "../src/services/medals";

test("artist fixtures and exact song podium evidence", () => {
  assert.equal(sampleMedals(0, null).total, 6);
  for (let tile = 0; tile < 9; tile++)
    for (let track = 0; track < 3; track++) {
      const { items } = sampleMedals(tile, track);
      for (const medal of items) {
        const { period, offset, school, song } = selection(
          new URL(medal.edition!, "http://localhost").searchParams,
        );
        const placement = sample(song, period, offset, school)[
          medal.design - 1
        ];
        assert.equal(placement.tile, tile);
        assert.equal(placement.track, track);
      }
    }
});
test("public medals isolate active subjects and skip unavailable definitions", async (t) => {
  process.env.CC_API_ORIGIN = "http://localhost";
  const id = "00000000-0000-4000-8000-000000000001";
  const row = {
    id: "123",
    subject_id: id,
    subject: "song",
    code: "weekly_champion",
    cadence: "weekly",
    earned_at: "2026-12-20T23:00:00Z",
    position: 1,
    edition: id,
    slot: null,
    institution_id: null,
    times_earned: 2,
    revoked_at: null,
  };
  const request = t.mock.method(
    global,
    "fetch",
    async (url: URL, opts: RequestInit) => {
      assert.equal(opts.cache, "no-store");
      if (url.pathname === "/v1/badges")
        return new Response(null, { status: 404 });
      assert.equal(url.search, "?offset=50");
      return Response.json({
        items: [
          row,
          { ...row, revoked_at: "2026-12-21" },
          { ...row, subject: "artist" },
          { ...row, subject_id: "00000000-0000-4000-8000-000000000002" },
        ],
        total: 54,
      });
    },
  );
  const medals = await publicMedals("song", id, 50);
  assert.deepEqual(
    medals?.items.map((m) => m.title),
    ["weekly champion"],
  );
  assert.equal(medals?.items[0].earned, "21 Dec 2026");
  request.mock.mockImplementation(
    async () => new Response(null, { status: 503 }),
  );
  assert.equal(await publicMedals("artist", id, 0), null);
});
