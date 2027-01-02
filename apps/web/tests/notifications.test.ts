import assert from "node:assert/strict";
import test from "node:test";
import {
  destination,
  readThrough,
  groupRows,
  type Local,
} from "../src/features/notifications/model";
import { deliver, releaseAlerts } from "../src/features/notifications/sample";
import type { Saved } from "../src/features/account/model";
import type { DemoSong } from "../src/features/studio/model";
const id = "00000000-0000-4000-8000-000000000011";
const row: Local = {
  role: "fan",
  topic: "charts",
  created_at: "2026-12-20T10:00:00Z",
  title: "Charts",
  body: "Open chart",
  id: "9007199254740992",
  read_at: null,
  href: "/",
};
test("decimal cutoff leaves newer arrivals unread and groups retain all members", () => {
  const newer = { ...row, id: "9007199254740993" };
  const marked = readThrough([newer, row], row.id);
  assert.equal(marked[0].read_at, null);
  assert(marked[1].read_at);
  assert.equal(
    groupRows(
      marked.map((r) => ({ ...r, group_key: "chart" })),
      new Date(row.created_at),
    )
      .get("Today")
      ?.get("fan:chart")?.length,
    2,
  );
});
test("only available typed destinations resolve to local routes", () => {
  for (const [type, href] of [
    ["moderation", "/account/cases"],
    ["edition", "/editions/" + id],
    ["song", "/songs/" + id],
    ["studio", "/account/studio/" + id],
    ["badges", "/artists/" + id + "/medals"],
  ]) {
    assert.equal(destination({ type, id, available: true }), href);
    assert.equal(destination({ type, id, available: false }), null);
  }
  assert.equal(
    destination({ type: "song", id: "https://example.org", available: true }),
    null,
  );
  assert.equal(destination({ type: "unknown", id, available: true }), null);
});
test("muting a topic preserves old items and other roles, release transitions are idempotent", () => {
  const saved: Saved = {
    active: true,
    google: false,
    role: "artist",
    email: "demo@example.com",
    name: "Ada",
    campus: "OAU",
    bio: "",
    genre: "Soul",
    inboxes: { fan: [row], artist: [] },
    alerts: { "fan.charts": false },
  };
  assert.equal(deliver(saved, "fan", "charts", row), saved);
  const s: DemoSong = {
    id,
    version: 2,
    head: 1,
    published: null,
    archived: false,
    links: [],
    metadata: { title: "Fixture" },
    submissions: [{ id, state: "submitted", revision: 1 }],
  };
  const updated = releaseAlerts(saved, undefined, s);
  assert.equal(updated.inboxes?.artist?.length, 1);
  assert.equal(updated.inboxes?.artist?.[0].href, "/account/studio/" + id);
  assert.equal(releaseAlerts(updated, s, { ...s, version: 3 }), updated);
  assert.deepEqual(updated.inboxes?.fan, [row]);
});
