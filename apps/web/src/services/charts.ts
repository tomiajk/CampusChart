import { z } from "zod";
import { detail, directory, uuid, type Entry } from "../lib/charts";

export async function read(path: string, signal = AbortSignal.timeout(3500)) {
  const url = new URL("/v1/" + path, process.env.CC_API_ORIGIN);
  const response = await fetch(url, {
    cache: "no-store",
    redirect: "error",
    signal,
  });
  if (response.status === 404) return null;
  if (!response.ok) throw Error("Chart service unavailable");
  return response.json();
}
export async function latest(offset: number) {
  const data = await read("charts?offset=" + offset);
  return data === null ? null : directory.parse(data).items;
}
async function label(
  row: Entry,
  kind: "artist" | "song",
  signal: AbortSignal,
): Promise<Entry> {
  if (!row.id || signal.aborted) return row;
  try {
    const data = await read(kind + "s/" + row.id, signal);
    const name =
      kind === "artist"
        ? "@" + z.string().parse(data.username)
        : z.string().parse(data.metadata.title);
    return { ...row, name };
  } catch {
    return row;
  }
}
export async function editionById(id: string) {
  if (!uuid.safeParse(id).success) return null;
  const data = await read("editions/" + id);
  if (!data) return null;
  const chart = detail.parse(data);
  if (chart.edition.id !== id) throw Error("Unexpected edition");
  return chart;
}
export async function published(id: string) {
  const chart = await editionById(id);
  if (!chart) return null;
  const entries: Entry[] = [];
  // Bound concurrent public profile reads. Restricted deployments may omit both catalogues.
  const budget = AbortSignal.timeout(2500);
  for (let i = 0; i < chart.entries.length; i += 8) {
    entries.push(
      ...(await Promise.all(
        chart.entries
          .slice(i, i + 8)
          .map((row) => label(row, chart.kind, budget)),
      )),
    );
  }
  return { ...chart, entries };
}

export type Summary = z.infer<typeof directory>["items"][number];
export function pageOffset(value?: string) {
  const n = Number(value);
  return Number.isSafeInteger(n) && n > 0 && n % 50 === 0 ? n : 0;
}
export async function archive(series: string, offset: number) {
  if (!uuid.safeParse(series).success) return null;
  const data = await read("charts/" + series + "/editions?offset=" + offset);
  if (!data) return null;
  const rows = directory.parse(data).items;
  if (rows.some((row) => row.series !== series))
    throw Error("Unexpected series");
  return rows;
}
