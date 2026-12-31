import { z } from "zod";
import { uuid } from "../../lib/charts";

const kind = z.enum(["artist", "song"]),
  cadence = z.enum(["weekly", "monthly", "yearly"]);
const date = z.iso.datetime({ offset: true });
export const effective = z.object({ effective_from: date });
export const receipt = z.object({
  id: uuid,
  revision: uuid,
  number: z.int().positive(),
});
export const proposal = z
  .object({
    id: uuid,
    series: uuid,
    starts_at: date,
    ends_at: date,
    version: z.string().min(1),
    kind,
    cadence,
    institution: uuid.nullable(),
    preparer: uuid,
    created_at: date,
    previous: uuid.nullable(),
    reason: z.string().max(500),
    checksum: z.string().regex(/^[a-f0-9]{64}$/),
    candidates: z
      .array(
        z.object({
          id: uuid,
          units: z.int().nonnegative(),
          institutions: z.array(uuid),
        }),
      )
      .max(100),
  })
  .refine(
    (p) =>
      Boolean(p.previous) === Boolean(p.reason.trim()) &&
      Date.parse(p.starts_at) < Date.parse(p.ends_at),
  );
export type Proposal = z.infer<typeof proposal>;

export const draft = z
  .object({
    kind,
    cadence,
    start: z.iso.date(),
    institution: uuid.optional(),
    previous: uuid.optional(),
    reason: z.string().trim().min(1).max(500).optional(),
  })
  .refine((d) => Boolean(d.previous) === Boolean(d.reason))
  .refine((d) => {
    const day = new Date(d.start);
    return d.cadence === "weekly"
      ? day.getUTCDay() === 1
      : day.getUTCDate() === 1 &&
          (d.cadence === "monthly" || day.getUTCMonth() === 0);
  });
export function bounds(d: z.infer<typeof draft>) {
  const end = new Date(d.start);
  if (d.cadence === "weekly") end.setUTCDate(end.getUTCDate() + 7);
  else end.setUTCMonth(end.getUTCMonth() + (d.cadence === "monthly" ? 1 : 12));
  return {
    starts_at: d.start + "T00:00:00+01:00",
    ends_at: end.toISOString().slice(0, 10) + "T00:00:00+01:00",
  };
}

export function ready(d: z.infer<typeof draft>, now = Date.now()) {
  return (
    now >=
    Date.parse(bounds(d).ends_at) +
      { weekly: 30, monthly: 120, yearly: 360 }[d.cadence] * 60000
  );
}
const fake = (n: number) =>
  "00000000-0000-4000-8000-" + String(n).padStart(12, "0");
export const example = fake(1);
export const previewKey = "cc:chart-preview";
export function preview(
  d: z.infer<typeof draft> = {
    kind: "artist",
    cadence: "weekly",
    start: "2026-12-07",
  },
  id = example,
): Proposal {
  return {
    kind: d.kind,
    cadence: d.cadence,
    ...bounds(d),
    id,
    series: fake(2),
    version: "Preview v1",
    institution: d.institution ?? null,
    preparer: fake(3),
    created_at: new Date().toISOString(),
    previous: d.previous ?? null,
    reason: d.previous ? "Sample correction notice" : "",
    checksum: "a".repeat(64),
    candidates: [7320, 6780, 6210].map((units, i) => ({
      id: fake(i + 4),
      units,
      institutions: [d.institution ?? fake(7)],
    })),
  };
}
