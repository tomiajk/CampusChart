import { z } from "zod";
import { uuid } from "../../lib/charts";
import { metadata, version, complete } from "../studio/model";
import { artists, tracks } from "../charts/sample";

const summary = z.object({
  id: uuid,
  song: uuid,
  state: z.enum(["submitted", "in_review"]),
  submitted_at: z.iso.datetime({ offset: true }),
});
export const queue = z.array(summary.extend(version.shape)).max(50);
export type Item = z.infer<typeof queue>[number];
export const detail = z.object({
  submission: summary.extend({
    num: z.int().positive(),
    declaration: z.string(),
  }),
  version: version.shape.version,
  artist: uuid,
  metadata: metadata.extend({
    isrc: z.string().optional(),
    label: z.string().optional(),
    duration_seconds: z.number().optional(),
    producers: z.string().array().optional(),
    songwriters: z.string().array().optional(),
    composer: z.string().optional(),
    related_song_id: uuid.optional(),
  }),
  possible_duplicates: uuid.array(),
});
export type Detail = z.infer<typeof detail>;
export const receipt = version.extend({
  submission_id: uuid,
  state: z.enum([
    "in_review",
    "published",
    "scheduled",
    "changes_requested",
    "rejected",
  ]),
});

export function decision(
  row: Detail,
  choice: string,
  note: string,
  time: string,
  inspected: boolean,
  now = Date.now(),
) {
  const version = row.version;
  if (choice === "start" && row.submission.state === "submitted")
    return { version };
  if (choice === "changes_requested" || choice === "rejected")
    return {
      version,
      decision: choice,
      reason: z.string().trim().min(1).max(2000).parse(note),
    };
  if (!inspected || !row.metadata.artwork_id || !complete(row.metadata))
    throw Error();
  if (choice === "approve") return { version, decision: "approve" };
  const at = Date.parse(time + "+01:00");
  if (
    choice !== "schedule" ||
    !Number.isFinite(at) ||
    at <= now ||
    at > now + 180 * 86400000
  )
    throw Error();
  return {
    version,
    decision: "approve",
    publish_at: new Date(at).toISOString(),
  };
}
const fake = (i: number) =>
  "00000000-0000-4000-8000-" + String(i).padStart(12, "0");
export function examples(): Detail[] {
  return [0, 1, 2].map((i) => ({
    submission: {
      id: fake(i + 1),
      song: fake(i + 4),
      num: i + 1,
      declaration: "v1",
      state: i === 1 ? "in_review" : "submitted",
      submitted_at: "2026-12-1" + i + "T10:00:00Z",
    },
    version: i + 3,
    artist: fake(i + 7),
    metadata: {
      title: tracks[i],
      genres: [1],
      languages: [10],
      explicit: false,
      release_date: "2026-12-01",
      version_type: "original",
      copyright_owner: artists[i],
      artwork_id: i === 2 ? undefined : fake(10 + i),
      credits: [{ role: "featured", name: artists[i + 3] }],
    },
    possible_duplicates: i === 0 ? [fake(20)] : [],
  }));
}
