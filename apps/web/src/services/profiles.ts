import { z } from "zod";
import { uuid } from "../lib/charts";
import { read } from "./charts";
const artist = z.object({
  picture_id: uuid.or(z.literal("")).optional(),
  cover_id: uuid.or(z.literal("")).optional(),
  artist_id: uuid,
  username: z.string(),
  primary_genre: z.string(),
  biography: z.string().optional(),
  indexing: z.boolean(),
  sharing: z.boolean(),
  streaming_links: z.record(z.string(), z.string()).optional(),
});
const song = z.object({
  id: uuid,
  artist_id: uuid,
  metadata: z.object({
    title: z.string(),
    release_date: z.string(),
    description: z.string().optional(),
  }),
  credits: z.array(
    z.object({ role: z.enum(["primary", "featured"]), name: z.string() }),
  ),
});
export type Profile = {
  image?: string;
  cover?: string;
  name: string;
  category: string;
  bio?: string;
  artistId?: string;
  artistName?: string;
  credits?: string[];
  index: boolean;
  share: boolean;
  links: [string, string][];
  recordings?: { id: string; provider: string; url: string }[];
};
export async function profile(
  kind: "artist" | "song",
  id: string,
): Promise<Profile | null> {
  if (!uuid.safeParse(id).success) return null;
  const path = kind + "s/" + id;
  const raw = await read(path);
  if (!raw) return null;
  let model: Profile;
  if (kind === "artist") {
    const a = artist.parse(raw);
    if (a.artist_id !== id) throw Error("Unexpected artist");
    model = {
      name: "@" + a.username,
      image: a.picture_id ? "/v1/media/" + a.picture_id : undefined,
      cover: a.cover_id ? "/v1/media/" + a.cover_id : undefined,
      category: a.primary_genre,
      bio: a.biography,
      index: a.indexing,
      share: a.sharing,
      links: Object.entries(a.streaming_links ?? {}),
    };
  } else {
    const s = song.parse(raw);
    if (s.id !== id) throw Error("Unexpected song");
    const [owner, links] = await Promise.all([
      read("artists/" + s.artist_id).catch(() => null),
      read(path + "/links").catch(() => null),
    ]);
    const a = artist.safeParse(owner);
    const destinations = z
      .array(
        z.object({
          id: uuid.optional(),
          song: uuid,
          provider: z.string(),
          url: z.string(),
        }),
      )
      .safeParse(links);
    model = {
      name: s.metadata.title,
      // Published releases require artwork. Storage IDs stay private.
      image: "/v1/songs/" + id + "/artwork?size=256",
      category: s.metadata.release_date,
      bio: s.metadata.description,
      artistId: s.artist_id,
      artistName:
        a.success && a.data.artist_id === s.artist_id
          ? "@" + a.data.username
          : undefined,
      credits: s.credits.map((c) => c.name + " · " + c.role),
      index: true,
      share: true,
      recordings: destinations.success
        ? destinations.data.flatMap((l) =>
            l.id &&
            l.song === id &&
            /^https:\/\//i.test(l.url) &&
            URL.canParse(l.url)
              ? [{ id: l.id, provider: l.provider, url: l.url }]
              : [],
          )
        : [],
      links: destinations.success
        ? destinations.data
            .filter((l) => l.song === id)
            .map((l) => [l.provider, l.url])
        : [],
    };
  }
  model.links = model.links.filter(
    ([, url]) => /^https:\/\//i.test(url) && URL.canParse(url),
  );
  return model;
}
