import test from "node:test";
import assert from "node:assert/strict";
import { fields, live, measured, scope } from "../src/features/analytics/model";
import { sampleReport } from "../src/features/analytics/sample";
import { sampleCSV } from "../src/features/analytics/export";

const titles = ["After Hours", "City Lights", "On My Way"];
const tracks = titles.map((title, fixture) => ({
  id: String(fixture),
  metadata: { title },
  fixture,
}));
const totals = {
  "7d": [93, 3985, 647, 208, 972],
  "28d": [315, 14957, 2401, 919, 3675],
  "12w": [828, 38906, 6234, 2356, 9508],
};
test("all prototype windows reconcile to campus, recording, destination and trend totals", () => {
  for (const period of ["7d", "28d", "12w"] as const) {
    const r = sampleReport("Ada", tracks, period);
    assert.deepEqual(
      fields.map((k) => r.current.values[k]),
      totals[period],
    );
    assert.equal(r.series.length, period === "12w" ? 24 : parseInt(period) * 2);
    for (const k of fields) {
      const sum = (arr: (number | null)[]) =>
        arr.reduce<number>((a, b) => a + (b ?? 0), 0);
      assert.equal(
        sum(Object.values(r.current.campuses[k]!)),
        r.current.values[k],
      );
      assert.equal(
        sum(r.series.slice(r.series.length / 2).map((b) => b.values[k])),
        r.current.values[k],
      );
      if (k === "clicks")
        assert.equal(
          sum(Object.values(r.current.destinations!)),
          r.current.values[k],
        );
      if (k === "views" || k === "likes" || k === "saves")
        assert.equal(sum(r.songs.map((s) => s[k])), r.current.values[k]);
    }
  }
});
test("song reports leave pre-release gaps and exports shield spreadsheet formulas", () => {
  const r = sampleReport(" =SUM(A1)", tracks, "12w", "0");
  assert.equal(r.previous.values.views, null);
  assert.equal(r.current.values.views, 11260);
  assert.equal(r.current.values.followers, null);
  assert(!scope("0").includes("followers"));
  const csv = sampleCSV(r);
  assert.match(csv, /"' =SUM/);
  assert.match(csv, /"Week starting"/);
  assert(!csv.includes("Net followers"));
  assert.match(csv, /"11260","Unavailable"/);
  assert(
    !measured(sampleReport("Ada", [{ id: "new", metadata: {} }], "7d", "new")),
  );
});
test("M13 redaction, zero, negative net, missing coverage and report scope", () => {
  const b = {
    status: "complete",
    start: "2026-12-01",
    end_exclusive: "2026-12-02",
    metrics: {
      net_followers: -2,
      views: 500,
      song_views: { song: 0 },
      opens: 0,
      like: null,
      institutions: null,
    },
  };
  const data = {
    song_id: "",
    period: "7d",
    current: b,
    previous: { ...b, status: "missing_coverage" },
    series: Array(14).fill(b),
  };
  const r = live(data, "7d", "Ada");
  assert.equal(r.current.values.followers, -2);
  assert.equal(r.current.values.views, 0);
  assert.equal(r.previous.values.clicks, null);
  assert.equal(r.current.values.likes, null);
  assert.equal(r.current.campuses.likes, null);
  assert.throws(() => live(data, "28d", "Ada"));
  assert.throws(() => live(data, "7d", "Ada", "other"));
  assert.throws(() => sampleCSV(r));
});
