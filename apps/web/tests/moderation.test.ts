import assert from "node:assert/strict";
import test from "node:test";
import {
  complaint,
  options,
  statement,
} from "../src/features/moderation/model";

test("guest safety reports are location-only and cannot include credit complaints", () => {
  const data = new FormData();
  data.set("explanation", "  Wrong credit  ");
  assert.throws(() => complaint(data, "song", "song", "primary", true));
  assert.equal(
    complaint(data, "artist", "https://example.test/artists/1", "privacy", true)
      .kind,
    "location",
  );
  assert(!options("artist", false).includes("featured"));
  assert.equal(
    complaint(data, "artist", "artist", "affiliation", false).kind,
    "institution",
  );
  assert.equal(
    complaint(data, "song", "song", "artwork", false).kind,
    "artwork",
  );
  data.set("explanation", "   ");
  assert.throws(() => statement(data));
});

test("rights intake requires a declaration and keeps claim fields out of ordinary reports", () => {
  const data = new FormData();
  for (const field of [
    "contact",
    "authority",
    "work",
    "basis",
    "remedy",
    "explanation",
  ])
    data.set(field, field === "contact" ? "ada@example.com" : field);
  assert.throws(() => complaint(data, "link", "claim", "rights", false));
  data.set("declaration", "on");
  const report = complaint(data, "link", "claim", "rights", false);
  assert.deepEqual(report.rights, {
    authority: "authority",
    work: "work",
    basis: "basis",
    remedy: "remedy",
    declaration: true,
  });
  assert.equal(report.target, "claim");
  assert.equal(report.kind, "link");
  assert.deepEqual(complaint(data, "song", "song", "featured", false), {
    kind: "credit",
    target: "song",
    category: "credits",
    explanation: "Missing featured artist · explanation",
  });
  data.delete("authority");
  assert.throws(() => complaint(data, "link", "claim", "rights", false));
});
