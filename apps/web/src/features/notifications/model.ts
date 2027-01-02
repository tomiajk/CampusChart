import { z } from "zod";
import { uuid } from "../../lib/charts";
import type { Role } from "../account/model";
export const topics = {
  charts: ["Weekly charts", "New nationwide chart editions"],
  campus: ["Campus charts", "New rankings at your university"],
  awards: ["Achievements", "Medals and personal milestones"],
  releases: ["New music", "Releases by artists you follow"],
  leaders: [
    "Artist milestones",
    "When an artist you follow reaches number one",
  ],
  rank: ["Ranking changes", "Chart entries and changes in your position"],
  submissions: ["Submissions", "Release decisions and song ownership reviews"],
  student: ["Student verification", "Changes to your campus verification"],
  collaborations: ["Collaborations", "Invitations and credit responses"],
  integrations: ["Connections", "Platform and song link updates"],
  reminders: ["Draft reminders", "Songs approaching draft expiry"],
  corrections: ["Corrections", "Updates to official results"],
  account: ["Account updates", "Welcome and profile changes"],
  security: ["Security", "Sign-in and account security activity"],
} as const;
export type Topic = keyof typeof topics;
export type Channel = Role | "account";
export function choices(role: Role, sample: boolean): Topic[] {
  if (!sample)
    return [
      "charts",
      "awards",
      "corrections",
      ...(role === "fan"
        ? (["releases"] as const)
        : ([
            "submissions",
            "collaborations",
            "integrations",
            "reminders",
          ] as const)),
    ];
  return role === "fan"
    ? ["charts", "campus", "awards", "releases", "leaders"]
    : ["charts", "campus", "awards", "rank", "submissions", "student"];
}
export const item = z.object({
  id: z.string().regex(/^\d+$/),
  role: z.enum(["fan", "artist", "account"]),
  topic: z.enum(Object.keys(topics) as [Topic, ...Topic[]]),
  title: z.string(),
  body: z.string(),
  created_at: z.iso.datetime({ offset: true }),
  read_at: z.iso.datetime({ offset: true }).nullable(),
  group_key: z.string().optional(),
  position: z.number().nullish(),
  gain: z.number().nullish(),
  corrected: z.boolean().optional(),
});
export type Item = z.infer<typeof item>;
export const localItem = item.extend({
  href: z.string().regex(/^\/(?![\\/])/),
});
export type Local = z.infer<typeof localItem>;
export const page = z.object({
  through: z.string().regex(/^\d+$/),
  next_cursor: z.string(),
  items: item.array().max(50),
});
export const counts = z.object({
  unread: z.number().int().nonnegative(),
  account_unread: z.number().int().nonnegative(),
});
export const prefs = z.object({
  version: z.number().int().nonnegative(),
  inbox: z.record(z.string(), z.boolean()),
});
export const path = "me/notifications";
export const prefsPath = "me/notification-preferences";
export const inbox = "/account/notifications";
export const preferences = inbox + "/preferences";

// Keep IDs as decimal strings. A PostgreSQL bigint can exceed Number.MAX_SAFE_INTEGER.
export function readThrough(items: Local[], through: string) {
  const now = new Date().toISOString();
  return items.map((row) =>
    !row.read_at && BigInt(row.id) <= BigInt(through)
      ? { ...row, read_at: now }
      : row,
  );
}
const target = z.object({
  available: z.boolean(),
  type: z.string(),
  id: uuid.nullable(),
});
export function destination(raw: unknown, artistId?: string) {
  const data = target.safeParse(raw);
  if (!data.success || !data.data.available) return null;
  const { type, id } = data.data;
  switch (type) {
    case "moderation":
      return "/account/cases";
    case "security":
      return "/account/settings";
    case "profile":
      return "/account";
    case "edition":
      return id && "/editions/" + id;
    case "song":
      return id && "/songs/" + id;
    case "studio":
      return id && "/account/studio/" + id;
    case "connections":
      return "/account/platforms";
    case "badges":
      return id || artistId
        ? "/artists/" + (id || artistId) + "/medals"
        : "/account#achievements";
    default:
      return null;
  }
}
export function groupRows(items: Item[], today = new Date()) {
  const groups = new Map<string, Map<string, Item[]>>();
  for (const row of items) {
    const label =
      new Date(row.created_at).toDateString() === today.toDateString()
        ? "Today"
        : "Earlier";
    const day = groups.get(label) ?? new Map<string, Item[]>();
    const key = row.role + ":" + (row.group_key || row.id);
    const members = day.get(key) ?? [];
    members.push(row);
    day.set(key, members);
    groups.set(label, day);
  }
  return groups;
}
