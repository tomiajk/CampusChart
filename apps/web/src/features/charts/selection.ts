import { editionCounts } from "./history";
export type Choice = {
  song: boolean;
  period: number;
  offset: number;
  school: string;
};
export function selection(params: Pick<URLSearchParams, "get">): Choice {
  const period = Number(params.get("period")) || 0;
  const p = period === 1 || period === 2 ? period : 0;
  const n = Number(params.get("edition"));
  const school = params.get("campus") ?? "";
  return {
    song: params.get("tab") === "songs",
    period: p,
    offset: Number.isInteger(n) && n >= 0 && n < editionCounts[p] ? n : 0,
    school: ["FUTA", "UNILAG", "OAU"].includes(school) ? school : "",
  };
}
export function chartUrl({ song, period, offset, school }: Choice) {
  const q = new URLSearchParams();
  if (song) q.set("tab", "songs");
  if (period) q.set("period", String(period));
  if (offset) q.set("edition", String(offset));
  if (school) q.set("campus", school);
  return q.size ? "/?" + q : "/";
}
