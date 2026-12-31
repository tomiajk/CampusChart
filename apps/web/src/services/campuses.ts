import { z } from "zod";
import { uuid } from "../lib/charts";
import { read } from "./charts";
import type { Highlights, Placement } from "../features/campuses/model";
const school = z.object({
  id: uuid,
  name: z.string(),
  initials: z.string(),
  state: z.string(),
});
const directory = z.object({
  items: z.array(school).max(25),
  next_cursor: z.string(),
});
export async function listCampuses(q: string, cursor: string) {
  const params = new URLSearchParams();
  if (q) params.set("q", q);
  if (cursor) params.set("cursor", cursor);
  const result = await read("institutions" + (params.size ? "?" + params : ""));
  return result === null ? null : directory.parse(result);
}
const card = z.object({
  kind: z.string(),
  id: uuid.nullable(),
  name: z.string().nullable(),
  position: z.number().int().positive().optional(),
  edition: uuid.optional(),
  gain: z.number().nullish(),
  restricted: z.boolean().optional(),
  released: z.string().optional(),
});
const highlights = z.object({
  institution: school,
  sections: z.record(z.string(), z.array(z.unknown()).max(10)),
});
export async function campusHighlights(id: string): Promise<Highlights | null> {
  if (!uuid.safeParse(id).success) return null;
  const path = "institutions/" + id;
  // M03 and M11 can be enabled independently. Preserve the directory identity during a highlights outage.
  const data = await read(path + "/highlights").catch(() => null);
  if (!data) {
    const info = await read(path);
    if (!info) return null;
    const identity = school.parse(info);
    if (identity.id !== id) throw Error("Unexpected institution");
    return {
      school: identity,
      artists: [],
      songs: [],
      rising: [],
      releases: [],
      unavailable: true,
    };
  }
  const { institution, sections } = highlights.parse(data);
  if (institution.id !== id) throw Error("Unexpected institution");
  function rows(key: string, kind: "artist" | "song"): Placement[] {
    return (sections[key] ?? []).flatMap((raw) => {
      const c = card.parse(raw);
      if (c.kind !== kind || !c.name || !c.id || c.restricted) return [];
      const change =
        c.gain == null
          ? undefined
          : c.gain === 0
            ? "="
            : (c.gain > 0 ? "↑ " : "↓ ") + Math.abs(c.gain);
      return [
        {
          id: c.id,
          name: c.name,
          kind,
          position: c.position,
          edition: c.edition,
          change,
          subtitle: c.released,
        },
      ];
    });
  }
  return {
    school: institution,
    artists: rows("weekly_artist", "artist"),
    songs: rows("weekly_song", "song"),
    rising: rows("rising", "artist"),
    releases: rows("new_releases", "song"),
    directory: rows("directory", "artist"),
  };
}
