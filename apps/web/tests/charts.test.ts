import test from "node:test";
import assert from "node:assert/strict";
import { date, movement, points } from "../src/lib/charts";
import { sample } from "../src/features/charts/sample";
import { latest, published } from "../src/services/charts";
test("Lagos boundary, point units and missing previous rank", () => {
  assert.equal(date("2026-12-20T23:00:00Z"), "21 Dec 2026");
  assert.equal(points(5244), "87.4");
  assert.deepEqual(sample(false).map(movement), [
    "↑ 3",
    "=",
    "↓ 2",
    "↓ 1",
    "=",
    "=",
    "=",
    "Back",
    "New",
  ]);
});
test("public API preserves redaction and rejects broken reads", async (t) => {
  process.env.CC_API_ORIGIN = "http://localhost";
  const id = "00000000-0000-4000-8000-000000000001";
  const chart = {
    edition: {
      id,
      starts_at: "2026-12-20T23:00:00Z",
      reason: "Correction",
      number: 2,
    },
    kind: "artist",
    institution: null,
    cadence: "weekly",
    units_per_point: 60,
    entries: [sample(false)[0], { ...sample(false)[1], id }],
  };
  const request = t.mock.method(global, "fetch", async (url: URL) =>
    url.pathname.includes("editions")
      ? Response.json(chart)
      : new Response(null, { status: 404 }),
  );
  assert.equal(await published("../private"), null);
  const result = await published(id);
  assert.equal(request.mock.callCount(), 2);
  assert.equal(result?.entries[0].name, undefined);
  assert.equal(result?.entries[1].name, undefined);
  assert.equal(await latest(0), null);
  request.mock.mockImplementation(
    async () => new Response(null, { status: 503 }),
  );
  await assert.rejects(latest(0));
  request.mock.mockImplementation(async () => Response.json({ items: [{}] }));
  await assert.rejects(latest(0));
});
