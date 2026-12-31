import { z } from "zod";
import { uuid } from "../../lib/charts";
import { reference } from "./access";

export const lookup = z.object({
  id: uuid.transform((id) => id.toLowerCase()),
  reference,
});

// M15 returns a single initial followed by a fixed mask. Discard unexpected
// fields or a changed contact format before any response reaches the view.
const masked = z.strictObject({
  id: uuid,
  email: z.string().regex(/^[^\s@]\*{3}@\*{3}$/u),
  created_at: z.iso.datetime({ offset: true }),
});
export function verifiedAccount(raw: unknown, id: string) {
  const result = masked.safeParse(raw);
  if (!result.success || result.data.id !== id)
    throw Error("Unverified account response");
  return result.data;
}
export type Account = z.infer<typeof masked>;
export const examples: Account[] = [
  {
    id: "00000000-0000-4000-8000-000000000101",
    email: "k***@***",
    created_at: "2026-09-14T09:15:00Z",
  },
  {
    id: "00000000-0000-4000-8000-000000000102",
    email: "a***@***",
    created_at: "2026-11-03T14:30:00Z",
  },
];
