import { sampleReceipt } from "../moderation/model";
import { localItem } from "../notifications/model";
import { demoSong } from "../studio/model";
import { z } from "zod";
export type Role = "fan" | "artist";
export type School = { id: string; initials: string; name: string };
export type Draft = {
  name: string;
  genre: string;
  bio: string;
  school: School | null;
  follows: string[];
};
export function blank(): Draft {
  return { name: "", genre: "", bio: "", school: null, follows: [] };
}
export function phoneNumber(raw: string) {
  return raw
    .trim()
    .replace(/[ ()-]/g, "")
    .replace(/^0(?=\d{10}$)/, "+234");
}
export function profileBody(role: Role, draft: Draft, version: number) {
  if (
    !draft.school ||
    draft.name.trim().length < 2 ||
    (role === "artist" && !draft.genre.trim())
  )
    throw Error("Check your profile details.");
  return {
    version,
    username: draft.name.trim(),
    institution_id: draft.school.id,
    ...(role === "artist"
      ? {
          details: {
            primary_genre: draft.genre.trim(),
            biography: draft.bio.trim(),
          },
        }
      : {}),
  };
}
export const account = z.object({
  role: z.enum(["fan", "artist"]),
  name: z.string(),
  campus: z.string(),
  genre: z.string(),
  bio: z.string(),
  version: z.number().optional(),
  privacy: z.record(z.string(), z.boolean()).optional(),
  status: z.string().optional(),
  photo: z.string().optional(),
  cover: z.string().optional(),
  streaming: z.record(z.string(), z.string()).optional(),
  connections: z
    .record(z.string(), z.enum(["Connected", "Expired", "Disconnected"]))
    .optional(),
  studio: z.array(demoSong).optional(),
  previewVerifiedCampus: z.string().optional(),
  inactiveCampus: z.string().optional(),
  inactiveSince: z.string().optional(),
  artistId: z.string().optional(),
});
export type Account = z.infer<typeof account>;
export const saved = account.extend({
  alternate: account.optional(),
  cases: sampleReceipt.array().optional(),
  inboxes: z
    .object({
      artist: localItem.array().optional(),
      fan: localItem.array().optional(),
    })
    .optional(),
  alerts: z.record(z.string(), z.boolean()).optional(),
  phone: z.string().optional(),
  email: z.string(),
  google: z.boolean(),
  active: z.boolean(),
});
export type Saved = z.infer<typeof saved>;
export function editBody(p: Account, next: Account) {
  if (!p.version || next.role !== p.role || next.name.trim().length < 2)
    throw Error("Invalid profile");
  return {
    version: p.version,
    username: next.name.trim(),
    details: {
      biography: next.bio.trim(),
      ...(p.role === "artist" ? { primary_genre: next.genre.trim() } : {}),
    },
    ...(p.role === "fan" && next.campus !== p.campus
      ? { institution_id: next.campus }
      : {}),
  };
}
