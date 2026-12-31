import assert from "node:assert/strict";
import test from "node:test";
import {
  creditStatus,
  transition,
  status,
  revise,
  type DemoSong,
} from "../src/features/studio/model";
import { destination } from "../src/features/studio/preview";
test("the invitation deadline applies only to unanswered credits", () => {
  const credit = { position: 1, expires: "2026-01-01T00:00:00Z" };
  const deadline = Date.parse(credit.expires);
  assert.equal(creditStatus(credit, deadline - 1), "Awaiting consent");
  assert.equal(creditStatus(credit, deadline), "Expired");
  assert.equal(
    creditStatus({ ...credit, accepted: true }, deadline),
    "Accepted",
  );
  assert.equal(
    creditStatus({ ...credit, accepted: false }, deadline),
    "Declined",
  );
});
const song: DemoSong = {
  id: crypto.randomUUID(),
  version: 1,
  head: 1,
  published: null,
  archived: false,
  submissions: [],
  links: [],
  metadata: {
    title: "Dawn",
    genres: [2],
    languages: [1],
    copyright_owner: "Ada",
    explicit: false,
    version_type: "original",
    release_date: "2026-10-10",
  },
};
test("review freezes the current revision and never leaks a pending edit", () => {
  const first = transition(song, "submit");
  assert.throws(() => transition(first, { title: "Other" }));
  const approved = transition(first, "publish");
  const changed = transition(approved, { ...song.metadata, title: "Next" });
  const returned = transition(
    transition(changed, "submit"),
    "changes_requested",
  );
  assert.equal(returned.approved?.title, "Dawn");
  assert.equal(status(returned), "Changes requested");
  assert.equal(status(transition(returned, "archive")), "Archived");
  const restored = transition(transition(approved, "archive"), "restore");
  assert.equal(status(restored), "Draft");
  assert.equal(restored.approved, undefined);
  assert.throws(() => transition({ ...approved, fixture: 0 }, "archive"));
  assert.throws(() =>
    transition({ ...song, metadata: { title: "Incomplete" } }, "submit"),
  );
});
test("complete replacements retain other terms, rights and registered credits", () => {
  const form = new FormData();
  for (const [key, value] of Object.entries({
    title: "Song",
    genre: "3",
    language: "1",
    features: "Bee, Kay",
    type: "original",
    copyright: "Ada",
  }))
    form.set(key, value);
  const d = revise(
    {
      ...song.metadata,
      genres: [1, 2],
      label: "Independent",
      credits: [{ role: "primary", artist_id: song.id }],
    },
    form,
  );
  assert.deepEqual(d.genres, [3, 2]);
  assert.equal(d.label, "Independent");
  assert.equal(d.credits?.[0].artist_id, song.id);
  assert.equal(d.credits?.[2].name, "Kay");
});
test("preview accepts recording URLs and rejects playlists and impostor hosts", () => {
  assert.deepEqual(
    destination("https://youtu.be/abcdefghijk?si=demo"),
    destination("https://music.youtube.com/watch?v=abcdefghijk"),
  );
  for (const url of [
    "https://youtube.com/playlist?list=x",
    "https://youtube.com/watch?v=abcdefghijk&list=x",
    "https://soundcloud.com/ada/song?secret_token=private",
    "https://youtube.com/watch?v=abcdefghijk&v=abcdefghijl",
    "https://open.spotify.com/artist/123",
    "https://user@youtu.be/abcdefghijk",
    "https://youtu.be.invalid/abcdefghijk",
  ])
    assert.throws(() => destination(url));
});
