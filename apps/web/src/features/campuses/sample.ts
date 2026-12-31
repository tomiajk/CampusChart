import { campuses } from "../discovery/catalogue";
import { artists, sample } from "../charts/sample";
import {
  snapshot,
  history,
  trackAt,
  editionCounts,
  campus,
} from "../charts/history";
import { songs, genre } from "../details/fixtures";
import type { Highlights, Placement } from "./model";
export const schools = campuses.map((c) => ({
  id: c.id,
  initials: c.name,
  name: c.subtitle!,
}));
export function label(period: number, offset: number) {
  const date = new Date(Date.UTC(2026, 11, 14));
  if (period === 2) return String(2026 - offset);
  if (period === 1) date.setUTCMonth(11 - offset);
  else date.setUTCDate(14 - 7 * offset);
  // Node and Chrome use different ICU range separators. Keep the server
  // and client text identical, including weeks spanning a month or year.
  const months = [
    "Jan",
    "Feb",
    "Mar",
    "Apr",
    "May",
    "Jun",
    "Jul",
    "Aug",
    "Sept",
    "Oct",
    "Nov",
    "Dec",
  ];
  const month = (d: Date) => months[d.getUTCMonth()];
  if (period !== 0) return month(date) + " " + date.getUTCFullYear();
  const end = new Date(date);
  end.setUTCDate(date.getUTCDate() + 6);
  let first = String(date.getUTCDate());
  if (date.getUTCMonth() !== end.getUTCMonth()) first += " " + month(date);
  if (date.getUTCFullYear() !== end.getUTCFullYear())
    first += " " + date.getUTCFullYear();
  return (
    first +
    "–" +
    end.getUTCDate() +
    " " +
    month(end) +
    " " +
    end.getUTCFullYear()
  );
}
function subject(tile: number, track: number | null): Placement {
  return {
    id: "sample-" + tile + (track ? "-" + track : ""),
    tile,
    name: track === null ? artists[tile] : songs[tile][track],
    kind: track === null ? "artist" : "song",
    subtitle: track === null ? genre[tile] : artists[tile],
  };
}
export function ranks(
  code: string,
  kind: number,
  period = 0,
  offset = 0,
): Placement[] {
  return snapshot(kind, period, offset, code).map((tile, index) => {
    const track = kind ? trackAt(tile, offset) : null;
    const previous = history(tile, track, period, true)[offset + 1];
    const delta = previous - index - 1;
    return {
      ...subject(tile, track),
      position: index + 1,
      change: previous
        ? delta === 0
          ? "="
          : (delta > 0 ? "↑ " : "↓ ") + Math.abs(delta)
        : "—",
    };
  });
}
export function winners(code: string, period: number) {
  return Array.from({ length: editionCounts[period] - 1 }, (_, i) => ({
    offset: i + 1,
    date: label(period, i + 1),
    artist: ranks(code, 0, period, i + 1)[0],
    song: ranks(code, 1, period, i + 1)[0],
  }));
}
export function preview(code: string): Highlights | null {
  const school = schools.find((s) => s.id === code);
  if (!school) return null;
  const leaders = ranks(code, 0);
  const artist = leaders[0];
  const wins = history(artist.tile!, null, 0, true).filter(
    (n) => n === 1,
  ).length;
  const rising = sample(false)
    .filter((r) => campus(r.tile!) === code && r.movement === "rise")
    .map((r) => ({
      ...subject(r.tile!, null),
      change: "↑ " + r.position_change,
    }));
  // The prototype dates the studio catalogue separately from other artists' second tracks.
  const releases = leaders
    .flatMap(({ tile }) =>
      (tile === 0 ? [0, 1, 2] : [1]).map((j) => ({
        ...subject(tile!, j),
        released:
          tile === 0
            ? ["2026-10-09", "2026-09-18", "2026-08-21"][j]
            : "2026-12-" + String(16 - tile!).padStart(2, "0"),
      })),
    )
    .sort((a, b) => b.released.localeCompare(a.released))
    .map((r) => ({ ...r, subtitle: r.subtitle + " · " + r.released }));
  return {
    school,
    artists: leaders,
    songs: ranks(code, 1),
    spotlight: { artist, wins },
    rising,
    releases,
  };
}
