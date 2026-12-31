import test from "node:test";
import assert from "node:assert/strict";
import { sampleResults } from "../src/features/discovery/catalogue";
import { discover, following } from "../src/services/discovery";

test("sample catalogue combines genre, institution, type and folded terms", () => {
  assert.deepEqual(
    sampleResults("alte", "", "OAU", "artist").Artists.map((a) => a.name),
    ["Dremo J"],
  );
  assert.equal(
    sampleResults("University of Lagos", "Afrobeats", "UNILAG", "song").Songs
      .length,
    3,
  );
  assert.equal(sampleResults("Palm Trees", "", "FUTA", "song").Songs.length, 0);
});
test("discovery hides restricted cards and separates session and public reads", async (t) => {
  process.env.CC_API_ORIGIN = "http://localhost";
  const request = t.mock.method(
    global,
    "fetch",
    async (url: URL, init: RequestInit) => {
      assert.equal(init.cache, "no-store");
      assert.equal(init.redirect, "error");
      if (url.pathname === "/v1/me/following") {
        assert.deepEqual(init.headers, { cookie: "__Host-cc-access=fixture" });
        return new Response(null, { status: 401 });
      }
      assert.deepEqual(init.headers, {});
      return Response.json({
        sections: {
          weekly_artist: [
            { kind: "artist", name: null, id: null, restricted: true },
          ],
        },
      });
    },
  );
  assert.match(String(await following()), /Sign in/);
  assert.equal(request.mock.callCount(), 0);
  assert.match(String(await following("fixture")), /again/);
  assert.deepEqual(
    (await discover(new URLSearchParams())).sections.weekly_artist,
    [],
  );
  request.mock.mockImplementation(
    async () => new Response(null, { status: 404 }),
  );
  assert.match(
    (await discover(new URLSearchParams("q=track"))).message!,
    /unavailable/,
  );
  request.mock.mockImplementation(
    async () => new Response(null, { status: 503 }),
  );
  await assert.rejects(following("fixture"));
  await assert.rejects(discover(new URLSearchParams()));
});

test("sample Explore lists the prototype releases newest first", () => {
  assert.deepEqual(
    sampleResults("", "", "", "all")["New releases"].map((item) => item.name),
    ["Palm Trees", "Next Stop", "High Tide", "Silhouette", "Level Up"],
  );
});
