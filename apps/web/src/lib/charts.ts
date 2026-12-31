import { z } from "zod";
export const uuid = z.string().uuid();
const edition = z.object({
  series: uuid.optional(),
  id: uuid,
  starts_at: z.iso.datetime({ offset: true }),
  reason: z.string(),
  number: z.number().int(),
});
const scope = z.object({
  kind: z.enum(["artist", "song"]),
  cadence: z.enum(["weekly", "monthly", "yearly"]),
  institution: uuid.nullable(),
});
export const directory = z.object({
  items: z
    .array(scope.extend({ ...edition.shape, delayed: z.boolean() }))
    .max(50),
});
export const detail = scope.extend({
  edition,
  units_per_point: z.literal(60),
  entries: z
    .array(
      z.object({
        id: uuid.nullable(),
        position: z.number().int().positive(),
        units: z.number().int(),
        peak: z.number().int(),
        appearances: z.number().int(),
        movement: z.enum([
          "unknown",
          "new",
          "return",
          "rise",
          "fall",
          "unchanged",
        ]),
        position_change: z.number().int().nullable(),
      }),
    )
    .max(100),
});
export type Entry = z.infer<typeof detail>["entries"][number] & {
  name?: string;
  subtitle?: string;
  tile?: number;
  track?: number | null;
};
export function movement(row: Entry) {
  const n = row.position_change;
  if (row.movement === "rise" || row.movement === "fall")
    return n === null ? "—" : (n > 0 ? "↑ " : "↓ ") + Math.abs(n);
  return { unknown: "—", new: "New", return: "Back", unchanged: "=" }[
    row.movement
  ];
}
export function date(value: string) {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "Africa/Lagos",
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(new Date(value));
}
export function points(units: number) {
  return (units / 60).toLocaleString("en-GB", { maximumFractionDigits: 2 });
}
