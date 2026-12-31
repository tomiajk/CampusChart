import { z } from "zod";
import { date, uuid } from "../lib/charts";
import type { Collection, Medal } from "../features/medals/model";
import { read } from "./charts";
export const award = z.object({
  id: z.string().regex(/^[1-9]\d*$/),
  subject: z.enum(["artist", "song"]),
  subject_id: uuid,
  code: z.string(),
  revoked_at: z.null(),
  cadence: z.enum(["weekly", "monthly", "yearly", "lifetime"]),
  earned_at: z.iso.datetime({ offset: true }),
  edition: uuid.nullable(),
  position: z.number().int().positive().nullable(),
  institution_id: uuid.nullable(),
  times_earned: z.number().int().positive(),
  slot: z.number().int().min(1).max(3).nullable(),
});
const timeline = z.object({
  items: z.array(z.unknown()).max(50),
  total: z.number().int().nonnegative(),
});
const catalogue = z.array(
  z.object({ code: z.string(), title: z.string(), subject: z.string() }),
);

export async function publicMedals(
  kind: "artist" | "song",
  id: string,
  offset: number,
): Promise<Collection | null> {
  if (!uuid.safeParse(id).success) return null;
  const result = timeline.safeParse(
    await read(
      kind + "s/" + id + "/badges" + (offset ? "?offset=" + offset : ""),
    ).catch(() => null),
  );
  if (!result.success) return null;
  const { items: rows, total } = result.data;
  const definitions = rows.length
    ? catalogue.safeParse(await read("badges").catch(() => null)).data
    : undefined;
  const items: Medal[] = [];
  for (const raw of rows) {
    const parsed = award.safeParse(raw);
    if (!parsed.success) continue;
    const a = parsed.data;
    if (a.subject !== kind || a.subject_id !== id) continue;
    items.push(
      medalFor(
        a,
        definitions?.find((d) => d.subject === kind && d.code === a.code)
          ?.title,
      ),
    );
  }
  return { items, total: items.length === rows.length ? total : items.length };
}

export function medalFor(
  a: z.infer<typeof award>,
  title = a.code.replaceAll("_", " "),
): Medal {
  const scope = a.institution_id ? "Campus" : a.edition ? "Nationwide" : "";
  const design =
    a.position && a.position <= 3
      ? a.position === 1 && a.cadence === "monthly"
        ? 0
        : a.position
      : 4;
  return {
    id: a.id,
    title,
    tier: [scope, a.cadence].filter(Boolean).join(" · "),
    design,
    earned: date(a.earned_at),
    times: a.times_earned,
    slot: a.slot ?? undefined,
    edition: a.edition ? "/editions/" + a.edition : undefined,
    description: a.position
      ? "Placed #" + a.position + " on the " + a.subject + " chart."
      : "Awarded for " + title + ".",
  };
}
