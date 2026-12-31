import test from "node:test";
import assert from "node:assert/strict";
import { profile } from "../src/services/profiles";

test("public song keeps credits when the artist is hidden and filters destinations", async (t) => {
  process.env.CC_API_ORIGIN = "http://localhost";
  const id = "00000000-0000-4000-8000-000000000001";
  const owner = "00000000-0000-4000-8000-000000000002";
  const song = {
    id,
    artist_id: owner,
    credits: [{ name: "A", role: "primary" }],
    metadata: { title: "Test", release_date: "2026-12-19" },
  };
  const request = t.mock.method(global, "fetch", async (url: URL) => {
    if (url.pathname.endsWith("/links"))
      return Response.json([
        {
          id: owner,
          song: id,
          provider: "spotify",
          url: "https://open.spotify.com/track/test",
        },
        { song: id, provider: "spotify", url: "javascript:void(0)" },
        {
          song: owner,
          provider: "spotify",
          url: "https://open.spotify.com/track/other",
        },
      ]);
    if (url.pathname.endsWith("/badges"))
      return new Response(null, { status: 503 });
    if (url.pathname.endsWith(owner))
      return new Response(null, { status: 404 });
    return Response.json(song);
  });
  assert.equal(await profile("song", "sample-0"), null);
  assert.equal(request.mock.callCount(), 0);
  const result = await profile("song", id);
  assert.deepEqual(result?.credits, ["A · primary"]);
  assert.equal(result?.artistName, undefined);
  assert.deepEqual(
    result?.recordings?.map((row) => row.id),
    [owner],
  );
  assert.deepEqual(result?.links, [
    ["spotify", "https://open.spotify.com/track/test"],
  ]);
  await assert.rejects(profile("song", "00000000-0000-4000-8000-000000000003"));
});
