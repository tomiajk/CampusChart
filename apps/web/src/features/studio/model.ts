import { z } from "zod";
import { uuid } from "../../lib/charts";

// PATCH replaces metadata. Retain optional fields and registered credits the compact editor doesn't change.
export const metadata = z.looseObject({
  title: z.string().optional(),
  genres: z.array(z.number()).optional(),
  languages: z.array(z.number()).optional(),
  release_date: z.string().optional(),
  explicit: z.boolean().optional(),
  version_type: z.string().optional(),
  copyright_owner: z.string().optional(),
  artwork_id: uuid.optional(),
  original_date: z.string().optional(),
  description: z.string().optional(),
  credits: z
    .array(
      z.object({
        role: z.enum(["featured", "primary"]),
        name: z.string().optional(),
        artist_id: uuid.optional(),
      }),
    )
    .optional(),
});
export type Data = z.infer<typeof metadata>;
export const terms = z.array(
  z.object({
    id: z.number(),
    kind: z.enum(["genre", "language"]),
    name: z.string(),
    retired: z.boolean(),
  }),
);
export type Terms = z.infer<typeof terms>;
export const version = z.object({
  id: uuid,
  version: z.number().int().positive(),
});
export const summary = version.extend({
  head: z.number(),
  published: z.number().nullable(),
  archived: z.boolean(),
});
export const detail = summary.extend({
  metadata,
  submissions: z.array(
    z.object({
      id: uuid,
      revision: z.number(),
      state: z.string(),
      reason: z.string().nullish(),
      publish_at: z.string().nullish(),
    }),
  ),
  credits: z
    .array(
      z.object({
        artist: uuid.nullish(),
        position: z.number(),
        accepted: z.boolean().nullish(),
        expires: z.string().optional(),
      }),
    )
    .nullish(),
});
export type Song = z.infer<typeof detail>;
export function creditStatus(
  credit: NonNullable<Song["credits"]>[number],
  now = Date.now(),
) {
  if (credit.accepted === true) return "Accepted";
  if (credit.accepted === false) return "Declined";
  return credit.expires && Date.parse(credit.expires) <= now
    ? "Expired"
    : "Awaiting consent";
}
export function latest(song: Song) {
  return song.submissions.find((s) => s.revision === song.head);
}
export function locked(song: Song) {
  return ["submitted", "in_review", "scheduled"].includes(
    latest(song)?.state ?? "",
  );
}
export function status(song: Song) {
  const state = latest(song)?.state;
  if (state === "scheduled") return "Scheduled";
  if (locked(song)) return "In review";
  if (song.archived) return "Archived";
  if (song.head === song.published) return "Published";
  return state === "changes_requested"
    ? "Changes requested"
    : state === "rejected"
      ? "Rejected"
      : "Draft";
}
export function complete(d: Data) {
  return !!(
    d.title?.trim() &&
    d.release_date &&
    d.genres?.length &&
    d.languages?.length &&
    d.version_type &&
    d.copyright_owner?.trim() &&
    typeof d.explicit === "boolean" &&
    (d.version_type !== "re_release" || d.original_date)
  );
}
export function revise(d: Data, form: FormData): Data {
  const value = (key: string) => String(form.get(key) ?? "").trim();
  const ids = (key: string, previous: number[] = []) => {
    const first = Number(value(key));
    return first
      ? [first, ...previous.slice(1).filter((id) => id !== first)]
      : [];
  };
  const names = value("features")
    .split(",")
    .map((n) => n.trim())
    .filter(Boolean);
  // Preserve registered credits in place, including additional primary artists.
  const credits: NonNullable<Data["credits"]> = [];
  for (const credit of d.credits ?? []) {
    if (credit.role !== "featured" || credit.artist_id) credits.push(credit);
    else if (names.length)
      credits.push({ role: "featured", name: names.shift() });
  }
  for (const name of names) credits.push({ role: "featured", name });
  return {
    ...d,
    title: value("title"),
    genres: ids("genre", d.genres),
    languages: ids("language", d.languages),
    release_date: value("date") || undefined,
    explicit: value("explicit") === "Explicit",
    version_type: value("type"),
    original_date: value("original") || undefined,
    copyright_owner: value("copyright"),
    description: value("description"),
    credits,
  };
}
export const claim = z.object({
  id: uuid,
  provider: z.string(),
  url: z.string(),
  state: z.string(),
  version: z.number(),
  preferred: z.boolean().optional(),
  feedback: z.string().nullish(),
});
export type Claim = z.infer<typeof claim>;
export const preview = z.object({
  claim_id: uuid,
  song_title: z.string().optional(),
  artist: z.string().optional(),
  version_type: z.string().optional(),
  destination: z.object({ provider: z.string(), url: z.string() }),
});
export const demoSong = detail.extend({
  approved: metadata.optional(),
  links: z.array(claim),
  fixture: z.number().optional(),
});
export type DemoSong = z.infer<typeof demoSong>;
export type Action =
  | "submit"
  | "withdraw"
  | "archive"
  | "restore"
  | "cancel"
  | "publish"
  | "changes_requested"
  | "delete";
export function transition(song: DemoSong, op: Action | Data): DemoSong {
  const next = { ...song, version: song.version + 1 };
  if (typeof op !== "string") {
    if (locked(song)) throw Error();
    return { ...next, metadata: op, head: song.head + 1 };
  }
  if (
    op === "submit" &&
    !locked(song) &&
    song.head !== song.published &&
    complete(song.metadata)
  ) {
    return {
      ...next,
      submissions: [
        { id: crypto.randomUUID(), revision: song.head, state: "submitted" },
        ...song.submissions,
      ],
    };
  }
  if (
    locked(song) &&
    ["publish", "withdraw", "changes_requested"].includes(op)
  ) {
    const state =
      op === "publish" ? "published" : op === "withdraw" ? "withdrawn" : op;
    next.submissions = song.submissions.map((s, i) =>
      i ? s : { ...s, state },
    );
    if (op === "publish")
      return {
        ...next,
        archived: false,
        approved: song.metadata,
        published: song.head,
      };
    return next;
  }
  if (
    !locked(song) &&
    song.fixture === undefined &&
    (op === "archive" || op === "restore")
  )
    // In the prototype restore reopens a private draft. Only another approval can make it public.
    return op === "archive"
      ? { ...next, archived: true }
      : {
          ...next,
          archived: false,
          published: null,
          approved: undefined,
          head: song.head + 1,
        };
  throw Error("Unsupported release transition");
}
