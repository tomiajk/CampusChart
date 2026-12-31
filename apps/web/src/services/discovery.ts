import { z } from "zod";
import { uuid } from "../lib/charts";
import type { Item, Sections } from "../features/discovery/catalogue";
const card = z.object({
  id: z.string().nullable(),
  name: z.string().nullable(),
  kind: z.enum(["artist", "song", "genre", "institution"]),
  gain: z.number().nullish(),
  credits: z.array(z.string()).nullish(),
  released: z.string().nullish(),
  explicit: z.boolean().optional(),
  restricted: z.boolean().optional(),
});
const home = z.object({
  sections: z.record(z.string(), z.array(card).max(10)),
});
const results = z.object({
  items: z.array(card).max(50),
  next_cursor: z.string(),
});
function items(rows: z.infer<typeof card>[]): Item[] {
  return rows.flatMap(
    ({ id, name, kind, restricted, credits, released, gain, explicit }) => {
      if (
        !id ||
        !name ||
        restricted ||
        !(kind === "genre" ? /^[1-9]\d*$/.test(id) : uuid.safeParse(id).success)
      )
        return [];
      const subtitle = [
        credits?.join(", "),
        released,
        gain && gain > 0 ? "↑ " + gain : null,
        explicit ? "Explicit" : null,
      ]
        .filter(Boolean)
        .join(" · ");
      return [{ id, name, kind, subtitle }];
    },
  );
}
async function get(path: string, token?: string) {
  const url = new URL("/v1/" + path, process.env.CC_API_ORIGIN);
  // Only the private feed needs the M01 access cookie. Never forward the browser cookie jar.
  if (
    token &&
    url.protocol !== "https:" &&
    !["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)
  )
    throw Error("Private feed requires HTTPS");
  return fetch(url, {
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(4000),
    headers: token
      ? { cookie: "__Host-cc-access=" + encodeURIComponent(token) }
      : {},
  });
}
export type Catalogue = { sections: Sections; next?: string; message?: string };
export async function discover(params: URLSearchParams): Promise<Catalogue> {
  const searching = !!params.size;
  const response = await get(searching ? "search?" + params : "explore");
  if (response.status === 404 || response.status === 422)
    return {
      sections: {},
      message:
        response.status === 422
          ? "These filters are unavailable. Clear them and try again."
          : searching
            ? "Search is unavailable."
            : "Explore is unavailable.",
    };
  if (!response.ok) throw Error("Discovery unavailable");
  const data = await response.json();
  if (searching) {
    const { items: rows, next_cursor } = results.parse(data);
    const hits = items(rows);
    return {
      sections: {
        Artists: hits.filter((x) => x.kind === "artist"),
        Songs: hits.filter((x) => x.kind === "song"),
        Campuses: hits.filter((x) => x.kind === "institution"),
      },
      next: next_cursor,
    };
  }
  return {
    sections: Object.fromEntries(
      Object.entries(home.parse(data).sections).map(([key, rows]) => [
        key,
        items(rows),
      ]),
    ),
  };
}
export async function following(token?: string) {
  if (!token)
    return "Sign in to see releases from the artists, campuses and genres you follow.";
  const response = await get("me/following", token);
  if (response.status === 401) return "Sign in again to see your releases.";
  if (response.status === 403 || response.status === 404)
    return "Following is unavailable for this account.";
  if (!response.ok) throw Error("Following unavailable");
  return z
    .array(
      z.object({
        id: uuid,
        name: z.string(),
        published_at: z.iso.datetime({ offset: true }),
      }),
    )
    .parse(await response.json());
}
