import { z } from "zod";
import { uuid } from "../../lib/charts";
import { reference } from "./access";
import { draft } from "./publication";
export const awardId = z
  .string()
  .regex(/^[1-9]\d{0,18}$/)
  .refine((v) => BigInt(v) <= 9223372036854775807n);
export const pending = z.object({ approval_id: uuid });
export type Action = "propose" | "approve" | "reconsider";
export function command(
  action: Action,
  id: string,
  reason: string,
  ref: string,
  approval: string,
) {
  return {
    path:
      "staff/awards/" +
      awardId.parse(id) +
      (action === "reconsider" ? "/reconsider" : "/revoke"),
    body: { reason: z.string().trim().min(1).max(500).parse(reason) },
    reference: reference.parse(ref),
    approval: action === "approve" ? uuid.parse(approval) : undefined,
  };
}
export function correction(id: string, data: unknown) {
  const row = z
    .object({
      kind: z.enum(["artist", "song"]),
      cadence: z.enum(["weekly", "monthly", "yearly"]),
      institution: uuid.nullable(),
      edition: z.object({
        id: uuid,
        revision: uuid,
        starts_at: z.iso.datetime({ offset: true }),
      }),
    })
    .parse(data);
  if (row.edition.id !== id) throw Error();
  const start = new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Africa/Lagos",
  }).format(new Date(row.edition.starts_at));
  const series = draft.parse({
    kind: row.kind,
    cadence: row.cadence,
    institution: row.institution ?? undefined,
    start,
  });
  return { ...series, previous: row.edition.revision };
}
