import { z } from "zod";
import { uuid } from "../../lib/charts";
import { request } from "../../services/account";

const preferences = z.object({
  search_history: z.boolean(),
  recent_views: z.boolean(),
  recent_opens: z.boolean(),
  recommendations: z.boolean(),
});
export type Preferences = z.infer<typeof preferences>;
export async function preferencesForAccount(change?: Partial<Preferences>) {
  return preferences.parse(
    await request("me/preferences", change ? "PATCH" : "GET", change),
  );
}
export async function recentSearches() {
  const schema = z
    .array(
      z.object({
        id: z.string().regex(/^[1-9]\d*$/),
        type: z.literal("search"),
        target: z.string(),
      }),
    )
    .max(5);
  return schema.parse(await request("me/searches"));
}
export async function suggestions(
  params: URLSearchParams,
  signal: AbortSignal,
) {
  const result = z.object({
    items: z
      .array(
        z.object({
          kind: z.enum(["artist", "song", "institution"]),
          id: uuid,
          name: z.string(),
        }),
      )
      .max(8),
  });
  return result.parse(
    await request("search/suggestions?" + params, "GET", undefined, signal),
  ).items;
}
export async function recommendations() {
  const schema = z.array(
    z.object({ id: uuid, name: z.string(), reason: z.string() }),
  );
  return schema
    .parse(await request("me/discovery"))
    .slice(0, 5)
    .map((row) => ({
      id: row.id,
      name: row.name,
      kind: "artist" as const,
      subtitle: row.reason,
    }));
}

export async function followedReleases(signal: AbortSignal) {
  const ids = z
    .array(uuid)
    .max(50)
    .parse(await request("me/recommendations", "GET", undefined, signal));
  const song = z.object({
    id: uuid,
    metadata: z.object({ title: z.string(), release_date: z.string() }),
  });
  // Bound the number of detail reads and tolerate a withdrawn release.
  const rows = await Promise.allSettled(
    [...new Set(ids)].slice(0, 5).map(async (id) => {
      const row = song.parse(
        await request("songs/" + id, "GET", undefined, signal),
      );
      if (row.id !== id) throw Error("Unexpected release");
      return {
        kind: "song" as const,
        id,
        name: row.metadata.title,
        subtitle: row.metadata.release_date,
      };
    }),
  );
  return rows.flatMap((row) => (row.status === "fulfilled" ? [row.value] : []));
}
