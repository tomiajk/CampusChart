import { z } from "zod";
import { uuid } from "../../lib/charts";
import { draft, bounds, example } from "./publication";
const cadence = z.enum(["weekly", "monthly", "yearly"]);
export function windowFor(
  start: string,
  frequency: string,
  local: string,
  now = Date.now(),
) {
  const d = draft.parse({ kind: "artist", start, cadence: frequency });
  const { starts_at, ends_at } = bounds(d);
  const cutoff = local ? new Date(local + "+01:00").toISOString() : undefined;
  const end = Date.parse(cutoff ?? ends_at);
  if (
    start < "2026-01-01" ||
    end <= Date.parse(starts_at) ||
    end > Date.parse(ends_at) ||
    end > now
  )
    throw Error();
  return { start, cadence: d.cadence, cutoff };
}
const date = z.iso.datetime({ offset: true }),
  hash = z.string().regex(/^[a-f0-9]{64}$/),
  count = z.int().nonnegative();
export const receipt = z.object({
  id: uuid,
  state: z.enum(["queued", "blocked", "completed"]),
});
const base = receipt.extend({
  simulation: z.literal(true),
  period: z.object({ start: date, end: date, cutoff: date, cadence }),
  version: z.literal("ng-v1"),
  units_per_point: z.literal(60),
  input_hash: hash,
  watermark: count,
});
const entry = z.object({
  id: uuid,
  institutions: z.array(uuid).nullable(),
  candidate_position: count.positive().nullable(),
  points: z.number(),
  units: count,
  direct_units: count,
  music_units: count,
  supporters: count,
  song_supporters: count,
  follows: count,
  likes: count,
  saves: count,
  tie: z.string(),
  exclusion: z.string().optional(),
  allocations: z
    .array(
      z.object({
        song: uuid,
        artist: z.union([uuid, z.literal("")]),
        units: count,
        included: z.boolean(),
      }),
    )
    .optional(),
});
export const run = z.discriminatedUnion("state", [
  base.extend({ state: z.enum(["queued", "blocked"]) }),
  base.extend({
    state: z.literal("completed"),
    checksum: hash,
    kind: z.enum(["song", "artist"]),
    institution: z.union([uuid, z.literal("")]),
    informational: z.boolean(),
    total: count,
    items: z
      .array(entry)
      .max(50)
      .nullable()
      .transform((v) => v ?? []),
    exclusions: z.record(z.string(), count),
  }),
]);
export type Run = z.infer<typeof run>;
export const target = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("song"), subject: uuid.lowercase() }),
  z.object({
    kind: z.literal("event"),
    subject: z
      .string()
      .regex(/^[1-9]\d{0,18}$/)
      .refine((s) => BigInt(s) <= 9223372036854775807n),
  }),
]);
const state = z.enum([
  "pending",
  "eligible",
  "duplicate",
  "ineligible",
  "flagged",
  "quarantined",
  "confirmed_fraud",
  "restored",
]);
export const saved = z.object({ id: count.positive() });
export const history = z.array(
  saved.extend({
    kind: z.enum(["event", "song"]),
    subject: z.string(),
    state,
    evidence: z.string(),
    recorded_at: date,
    reviewer: uuid,
  }),
);
export type Review = z.infer<typeof target> & { rows: z.infer<typeof history> };
export function choices(previous?: string) {
  const held = previous && previous !== "eligible" && previous !== "restored";
  return state.options.filter((s) => s !== (held ? "eligible" : "restored"));
}
export function decision(r: Review, value: string, note: string) {
  if (!choices(r.rows[0]?.state).some((s) => s === value)) throw Error();
  return {
    kind: r.kind,
    subject: r.subject,
    previous: r.rows[0]?.id ?? 0,
    state: state.parse(value),
    evidence: z.string().trim().min(1).max(1000).parse(note),
  };
}
export type Filter = {
  id: string;
  kind: string;
  institution: string;
  excluded: boolean;
  offset: number;
};
export function demo(f: Filter, w = windowFor("2026-12-07", "weekly", "")) {
  const b = bounds({ ...w, kind: "artist" });
  return run.parse({
    id: f.id,
    state: "completed",
    simulation: true,
    period: {
      cadence: w.cadence,
      start: b.starts_at,
      end: b.ends_at,
      cutoff: w.cutoff ?? b.ends_at,
    },
    version: "ng-v1",
    units_per_point: 60,
    input_hash: "a".repeat(64),
    watermark: 240,
    checksum: "b".repeat(64),
    kind: f.kind,
    institution: f.institution,
    informational: !!f.institution,
    total: f.excluded || f.institution ? 1 : 3,
    exclusions: { insufficient_support: 1 },
    items: (f.excluded ? [4] : f.institution ? [1] : [1, 2, 3]).map((n) => ({
      id: example.slice(0, -1) + n,
      institutions: [example],
      candidate_position: f.excluded || f.institution ? null : n,
      points: 20 - n,
      units: (20 - n) * 60,
      direct_units: (20 - n) * 60,
      music_units: 0,
      supporters: n === 4 ? 2 : 12 - n,
      song_supporters: 0,
      follows: 0,
      likes: 20 - n,
      saves: 0,
      tie: "sample",
      exclusion: f.excluded ? "insufficient_support" : undefined,
    })),
  });
}
