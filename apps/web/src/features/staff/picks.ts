import { z } from "zod";
import { uuid } from "../../lib/charts";
import { sampleResults, type Item } from "../discovery/catalogue";
export const kind = z.enum(["artist", "song", "institution"]);
export type Kind = z.infer<typeof kind>;
const date = z.iso.datetime({ offset: true });
const reason = z
  .string()
  .trim()
  .min(1)
  .max(500)
  .refine((s) => !s.includes("\0"));
const week = 7 * 86400000;
function valid(start: string, end: string) {
  const duration = Date.parse(end) - Date.parse(start);
  return duration > 0 && duration <= week;
}
export const receipt = z.object({ id: uuid });
export const preview = receipt
  .extend({
    kind,
    name: z.string().trim().min(1),
    target: uuid,
    reason,
    starts_at: date,
    ends_at: date,
    author: uuid,
    reviewer: uuid.nullable(),
    approved_at: date.nullable(),
  })
  .refine(
    (p) =>
      valid(p.starts_at, p.ends_at) &&
      !!p.reviewer === !!p.approved_at &&
      p.reviewer !== p.author,
  );
export type Pick = z.infer<typeof preview>;
export function proposal(
  item: Item,
  note: string,
  from: string,
  to: string,
  now = Date.now(),
) {
  const start = date.parse(from + ":00+01:00"),
    end = date.parse(to + ":00+01:00");
  if (!valid(start, end) || Date.parse(end) <= now) throw Error();
  return {
    id: uuid.parse(item.id),
    kind: kind.parse(item.kind),
    reason: reason.parse(note),
    start,
    end,
  };
}
export function status(p: Pick, now = Date.now()) {
  if (Date.parse(p.ends_at) <= now) return "Expired";
  if (!p.approved_at) return "Awaiting approval";
  return Date.parse(p.starts_at) > now ? "Scheduled" : "Approved window open";
}
export function lagos(time: string) {
  return new Date(time).toLocaleString("en-GB", {
    timeZone: "Africa/Lagos",
    dateStyle: "medium",
    timeStyle: "short",
  });
}
export function localTime(ms: number) {
  return new Date(ms + 3600000).toISOString().slice(0, 16);
}
const results = z.object({
  items: z
    .array(
      z.object({
        kind: z.string(),
        id: z.string().nullable(),
        name: z.string().nullable(),
        restricted: z.boolean().optional(),
        credits: z.array(z.string()).nullish(),
      }),
    )
    .max(50),
  next_cursor: z.string(),
});
export function matches(raw: unknown, type: Kind) {
  const { items, next_cursor } = results.parse(raw);
  return {
    next: next_cursor,
    rows: items.flatMap((r): Item[] =>
      r.kind === type &&
      !r.restricted &&
      r.name &&
      r.id &&
      uuid.safeParse(r.id).success
        ? [
            {
              kind: type,
              id: r.id,
              name: r.name,
              subtitle: r.credits?.join(", "),
            },
          ]
        : [],
    ),
  };
}
export function sampleItems(type: Kind, q: string) {
  return Object.values(sampleResults(q, "", "", type)).flat();
}
export const fake = (n: number) =>
  "00000000-0000-4000-8000-" + String(n).padStart(12, "0");
export function sampleId(item: Item) {
  const type = kind.parse(item.kind);
  const i = sampleItems(type, "").findIndex((r) => r.id === item.id);
  if (i < 0) throw Error();
  return fake((kind.options.indexOf(type) + 1) * 100 + i);
}
