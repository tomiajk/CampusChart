import {
  day,
  fields,
  type Report,
  type Bucket,
  type Period,
  type Field,
  type Count,
  type Values,
} from "./model";

const end = Date.UTC(2026, 11, 14);
const campuses = ["FUTA", "UNILAG", "OAU"];
const destinations = [
  "Spotify",
  "Apple Music",
  "YouTube Music",
  "SoundCloud",
  "Audiomack",
];
const audience = [892, 568, 380];
const releases = ["2026-10-09", "2026-09-18", "2026-08-21"].map((s) =>
  Date.parse(s),
);
const iso = (n: number) => new Date(end - n * day).toISOString().slice(0, 10);
const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);
// Reproduce the prototype's fixed 168-day ledger. Only the three original recordings have activity.
function ledger() {
  return Array.from({ length: 168 }, (_, n) =>
    campuses.map((_, c) => ({
      followers: Math.max(
        0,
        [6, 3, 2][c] +
          Math.round(
            2 * Math.sin(n * 0.57 + c) + 1.7 * Math.cos(n * 0.19 + c * 3),
          ) -
          Math.floor(n / 42),
      ),
      songs: releases.map((date, id) => {
        if (end - n * day < date) return null;
        const views = Math.round(
          (1.35 + Math.sin((n + id * 8 + c) * 0.38) * 0.28 - n * 0.004) *
            [51, 36, 24][(c + id) % 3] +
            ((n * 7 + id * 19 + c) % 23),
        );
        const links = [0.085, 0.045, 0.068, 0.032, 0.026].map((weight, p) =>
          Math.floor(views * weight + ((n + p * 2 + id + c) % 4) / 4),
        );
        return {
          views,
          likes: Math.round(views * (0.16 + 0.05 * Math.sin(n + id + c))),
          saves: Math.floor(views * (0.07 + 0.03 * Math.cos(n * 0.5 + id))),
          clicks: sum(links),
          links,
        };
      }),
    })),
  );
}
type Recording = { id: string; fixture?: number; metadata: { title?: string } };
export function sampleReport(
  artist: string,
  tracks: Recording[],
  period: Period,
  id?: string,
): Report {
  const track = tracks.find((t) => t.id === id);
  if (id && !track) throw Error("Unknown song");
  const fixture = track ? (track.fixture ?? -1) : undefined;
  const data = ledger();
  const days = period === "12w" ? 84 : parseInt(period);
  const step = period === "12w" ? 7 : 1;
  function total(
    key: Field | number,
    start: number,
    length: number,
    which = fixture,
    campus?: number,
  ): Count {
    let value: Count = null;
    for (let n = start; n < start + length; n++) {
      for (const [c, row] of data[n].entries()) {
        if (campus !== undefined && campus !== c) continue;
        if (key === "followers") {
          if (which === undefined) value = (value ?? 0) + row.followers;
          continue;
        }
        for (const [i, song] of row.songs.entries()) {
          if (!song || (which !== undefined && which !== i)) continue;
          value =
            (value ?? 0) +
            (typeof key === "number" ? song.links[key] : song[key]);
        }
      }
    }
    return value;
  }
  function bucket(start: number, length: number, summary = false): Bucket {
    const metric = (k: Field) => total(k, start, length);
    const values = Object.fromEntries(
      fields.map((k) => [k, metric(k)]),
    ) as Values;
    const mix =
      summary && !id
        ? Object.fromEntries(
            campuses.map((c, i) => [
              c,
              audience[i] - (total("followers", 0, start, undefined, i) ?? 0),
            ]),
          )
        : null;
    const closing = mix ? sum(Object.values(mix)) : null;
    return {
      start: iso(start + length - 1),
      end: iso(start),
      values,
      status: values.views === null ? "pre_release" : "complete",
      campuses: summary
        ? Object.fromEntries(
            fields.map((k) => [
              k,
              values[k] === null
                ? null
                : Object.fromEntries(
                    campuses.map((c, i) => [
                      c,
                      total(k, start, length, fixture, i),
                    ]),
                  ),
            ]),
          )
        : {},
      destinations:
        summary && values.clicks !== null
          ? (Object.fromEntries(
              destinations.map((name, i) => [name, total(i, start, length)]),
            ) as Record<string, number>)
          : null,
      mix,
      closing,
      opening: closing === null ? null : closing - (values.followers ?? 0),
    };
  }
  return {
    artist,
    id,
    title: track?.metadata.title ?? artist,
    sample: true,
    period,
    current: bucket(0, days, true),
    previous: bucket(days, days, true),
    series: Array.from({ length: (days * 2) / step }, (_, i) =>
      bucket(2 * days - (i + 1) * step, step),
    ),
    songs: id
      ? []
      : tracks
          .map((t) => {
            const count = (k: Field) => total(k, 0, days, t.fixture ?? -1);
            return {
              id: t.id,
              title: t.metadata.title || "Untitled",
              views: count("views"),
              likes: count("likes"),
              saves: count("saves"),
            };
          })
          .sort((a, b) => (b.views ?? -1) - (a.views ?? -1)),
  };
}
