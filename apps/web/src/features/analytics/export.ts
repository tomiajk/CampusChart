import { z } from "zod";
import { request } from "../../services/account";
import { uuid } from "../../lib/charts";
import { label, scope, type Report, type Count } from "./model";

function cell(v: string | Count) {
  const s = String(v ?? "Unavailable");
  // Escaping CSV quotes alone leaves spreadsheet formulas executable.
  return (
    '"' +
    (typeof v === "string" && /^\s*[=+@-]/.test(s) ? "'" : "") +
    s.replaceAll('"', '""') +
    '"'
  );
}
export function sampleCSV(r: Report) {
  if (!r.sample) throw Error("Use the private export service");
  const { current: c, previous: p } = r;
  const rows: (string | Count)[][] = [
    ["CampusCharts sample data", r.artist, r.id ? r.title : "All songs"],
    ["Selected", c.start, c.end],
    ["Previous", p.start, p.end],
    ["Group", "Name", "Metric", "Selected", "Previous"],
  ];
  for (const key of scope(r.id)) {
    rows.push(["Total", r.title, label(key), c.values[key], p.values[key]]);
    for (const [name, count] of Object.entries(c.campuses[key] ?? {}))
      rows.push([
        "Campus",
        name,
        label(key),
        count,
        p.campuses[key]?.[name] ?? null,
      ]);
  }
  for (const [name, count] of Object.entries(c.mix ?? {}))
    rows.push([
      "Audience",
      name,
      "Followers at end",
      count,
      p.mix?.[name] ?? null,
    ]);
  for (const [name, count] of Object.entries(c.destinations ?? {}))
    rows.push([
      "Destination",
      name,
      "Link clicks",
      count,
      p.destinations?.[name] ?? null,
    ]);
  const half = r.series.length / 2;
  r.series.slice(half).forEach((b, i) => {
    for (const key of scope(r.id))
      rows.push([
        r.period === "12w" ? "Week starting" : "Day",
        b.start,
        label(key),
        b.values[key],
        r.series[i].values[key],
      ]);
  });
  return "\uFEFF" + rows.map((row) => row.map(cell).join(",")).join("\r\n");
}

export async function download(r: Report, signal: AbortSignal) {
  let blob: Blob;
  if (r.sample)
    blob = new Blob([sampleCSV(r)], { type: "text/csv;charset=utf-8" });
  else {
    const job = z
      .object({ id: uuid, status: z.literal("ready") })
      .parse(
        await request(
          "me/analytics/exports",
          "POST",
          { period: r.period, song_id: r.id },
          signal,
        ),
      );
    const response = await fetch(
      "/v1/me/analytics/exports/" + job.id + "/download",
      {
        mode: "same-origin",
        credentials: "same-origin",
        cache: "no-store",
        redirect: "error",
        signal,
      },
    );
    if (
      !response.ok ||
      !response.headers.get("content-type")?.startsWith("text/csv")
    )
      throw Error();
    blob = await response.blob();
  }
  signal.throwIfAborted();
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download =
    "CampusCharts-" +
    (r.id ? "song-" + r.id : "artist") +
    "-" +
    r.period +
    ".csv";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 3000);
}
