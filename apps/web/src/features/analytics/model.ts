import { z } from "zod";
import { uuid } from "../../lib/charts";

export const periods = { "7d": "7 days", "28d": "28 days", "12w": "12 weeks" };
export type Period = keyof typeof periods;
export const fields = [
  "followers",
  "views",
  "likes",
  "saves",
  "clicks",
] as const;
export type Field = (typeof fields)[number];
export const labels = {
  followers: "Net followers",
  views: "Song views",
  likes: "Song likes",
  saves: "Saves",
  clicks: "Link clicks",
};
export type Count = number | null;
export type Values = Record<Field, Count>;
export type Split = Record<string, number> | null;
export type Bucket = {
  start: string;
  end: string;
  values: Values;
  campuses: Partial<Record<Field, Split>>;
  mix: Split;
  destinations: Split;
  opening: Count;
  closing: Count;
  status: string;
};
export type Track = {
  id: string;
  title: string;
  views: Count;
  likes: Count;
  saves: Count;
};
export type Report = {
  period: Period;
  artist: string;
  title: string;
  id?: string;
  sample: boolean;
  current: Bucket;
  previous: Bucket;
  series: Bucket[];
  songs: Track[];
};
export function scope(id?: string) {
  return fields.filter((k) => !id || k !== "followers");
}
export function label(k: Field, id?: string, sample = true) {
  return !sample && !id && k === "likes" ? "Likes" : labels[k];
}
export function format(n: Count) {
  return n === null ? "—" : n.toLocaleString("en-GB");
}
export function delta(a: Count, b: Count) {
  if (a === null || b === null) return "No comparison";
  return a === b ? "No change" : (a > b ? "+" : "") + format(a - b);
}
export const day = 86400000;
export function date(iso: string, year = false) {
  return new Date(iso).toLocaleDateString("en-GB", {
    timeZone: "UTC",
    day: "numeric",
    month: "short",
    ...(year ? { year: "numeric" } : {}),
  });
}
export function span(b: Bucket) {
  return date(b.start) + " – " + date(b.end, true);
}
export function measured(r: Report) {
  return r.series.some((b) => scope(r.id).some((k) => b.values[k] !== null));
}
const group = z.record(z.string(), z.number());
const bucket = z.object({
  start: z.iso.date(),
  end_exclusive: z.iso.date(),
  status: z.string(),
  metrics: z
    .record(z.string(), z.union([z.number(), group, z.null()]))
    .nullable(),
});
const response = z.object({
  period: z.enum(["7d", "28d", "12w"]),
  song_id: z.string(),
  current: bucket,
  previous: bucket,
  series: z.array(bucket),
  top_by_views: z.array(uuid).max(5).optional(),
});
// Use M13's window aggregates directly. Summing daily unique actors would double-count repeat visitors.
function normalize(b: z.infer<typeof bucket>, song: boolean): Bucket {
  const m = b.status === "complete" ? b.metrics : null;
  const number = (key: string) =>
    typeof m?.[key] === "number" ? m[key] : null;
  const split = (key: string) => (typeof m?.[key] === "object" ? m[key] : null);
  const views = split("song_views");
  const campuses = split("institutions");
  return {
    start: b.start,
    end: new Date(Date.parse(b.end_exclusive) - day).toISOString().slice(0, 10),
    status: b.status,
    values: {
      followers: song ? null : number("net_followers"),
      views: song
        ? number("views")
        : views
          ? Object.values(views).reduce((a, b) => a + b, 0)
          : null,
      likes: number("like"),
      saves: number("save"),
      clicks: number("opens"),
    },
    campuses: Object.fromEntries(fields.map((k) => [k, campuses])),
    mix: song ? null : split("follower_institutions"),
    destinations: split("destinations"),
    opening: number("opening_followers"),
    closing: number("active_follow"),
  };
}
export function live(
  raw: unknown,
  period: Period,
  artist: string,
  id?: string,
): Report {
  const data = response.parse(raw);
  const n = period === "12w" ? 12 : parseInt(period);
  if (
    data.period !== period ||
    data.song_id !== (id ?? "") ||
    data.series.length !== n * 2
  )
    throw Error("Unexpected report scope");
  const counts =
    data.current.status === "complete"
      ? data.current.metrics?.song_views
      : null;
  const songs = (id ? [] : (data.top_by_views ?? [])).map((key, i) => ({
    id: key,
    title: "Song " + (i + 1),
    views: counts && typeof counts === "object" ? (counts[key] ?? null) : null,
    likes: null,
    saves: null,
  }));
  return {
    artist,
    title: id ? "Song analytics" : artist,
    id,
    period,
    sample: false,
    songs,
    current: normalize(data.current, !!id),
    previous: normalize(data.previous, !!id),
    series: data.series.map((b) => normalize(b, !!id)),
  };
}
