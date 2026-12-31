import assert from "node:assert/strict";
import test from "node:test";
import { sample, songs } from "../src/features/charts/sample";
import {
  editionCounts,
  history,
  trackAt,
} from "../src/features/charts/history";
import { chartUrl, selection } from "../src/features/charts/selection";
import { archive } from "../src/services/charts";
test("sample ranks never see future history and campus scores retain national units", () => {
  for (const [period, count] of editionCounts.entries()) {
    for (let offset = 0; offset < count; offset++)
      for (const song of [true, false]) {
        const national = sample(song, period, offset);
        for (const school of ["FUTA", "UNILAG", "OAU"]) {
          const choice = { period, offset, song, school };
          assert.deepEqual(
            selection(
              new URL(chartUrl(choice), "http://localhost").searchParams,
            ),
            choice,
          );
          for (const row of sample(song, period, offset, school)) {
            const tile = row.tile!;
            const track = song ? trackAt(tile, offset) : null;
            const ranks = history(tile, track, period, true).slice(offset);
            assert.equal(
              row.units,
              national.find((r) => r.tile === tile)?.units,
            );
            assert.equal(row.position, ranks[0]);
            assert.equal(row.peak, Math.min(...ranks.filter(Boolean)));
            assert.equal(row.appearances, ranks.filter(Boolean).length);
            if (track !== null) assert.equal(row.name, songs[tile][track]);
            if (offset === count - 1) assert.equal(row.movement, "unknown");
          }
        }
      }
  }
  assert.deepEqual(
    selection(new URLSearchParams("campus=BAD&period=2&edition=10")),
    { period: 2, offset: 0, song: false, school: "" },
  );
});
test("published history respects disabled archives and rejects another series", async (t) => {
  process.env.CC_API_ORIGIN = "http://localhost";
  const id = "00000000-0000-4000-8000-000000000001";
  const request = t.mock.method(global, "fetch", async (url: URL) => {
    assert.equal(
      url.pathname + url.search,
      "/v1/charts/" + id + "/editions?offset=50",
    );
    return new Response(null, { status: 404 });
  });
  assert.equal(await archive(id, 50), null);
  request.mock.mockImplementation(async () =>
    Response.json({
      items: [
        {
          id,
          series: "00000000-0000-4000-8000-000000000002",
          kind: "artist",
          cadence: "weekly",
          institution: null,
          delayed: false,
          starts_at: "2026-12-01T00:00:00Z",
          reason: "",
          number: 1,
        },
      ],
    }),
  );
  await assert.rejects(archive(id, 50), /Unexpected series/);
});
