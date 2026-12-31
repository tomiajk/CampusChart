import { history, snapshot, trackAt, campus } from "./history";
import type { Entry } from "../../lib/charts";
export const artists = [
  "Kayo",
  "Amara V",
  "Dremo J",
  "Tobi Grey",
  "Mira Sol",
  "Zeno",
  "Naya",
  "Seyi B",
  "Lola Rae",
];
export const tracks = [
  "After Hours",
  "Soft Life",
  "Outside",
  "Palmwine",
  "Closer",
  "No Sleep",
  "Replay",
  "Slow Down",
  "Sunrise",
];
export const songs = tracks.map((s, i) => [
  s,
  ...[
    ["City Lights", "On My Way"],
    ["Palm Trees", "Moonlight"],
    ["Next Stop", "Free Fall"],
    ["High Tide", "Every Night"],
    ["Silhouette", "Hold On"],
    ["Level Up", "Rush Hour"],
    ["Open Road", "Sunday"],
    ["Stay Close", "Breathe"],
    ["Gold Dust", "Daybreak"],
  ][i],
]);

export function sample(
  song: boolean,
  period = 0,
  offset = 0,
  school = "",
): Entry[] {
  const national = snapshot(Number(song), period, offset);
  return national
    .filter((tile) => !school || campus(tile) === school)
    .map((tile, i) => {
      const track = song ? trackAt(tile, offset) : null;
      const ranks = history(tile, track, period, !!school).slice(offset);
      const placed = ranks.filter(Boolean);
      const delta = ranks[1] ? ranks[1] - ranks[0] : null;
      return {
        tile,
        track,
        name: track === null ? artists[tile] : songs[tile][track],
        subtitle: (song ? artists[tile] + " · " : "") + campus(tile),
        id: null,
        position: i + 1,
        // Campus filtering changes position only. The illustration uses nationwide order.
        units: 5244 - 222 * national.indexOf(tile),
        peak: Math.min(...placed),
        appearances: placed.length,
        position_change: delta,
        movement:
          ranks.length === 1
            ? "unknown"
            : delta === null
              ? placed.length > 1
                ? "return"
                : "new"
              : delta > 0
                ? "rise"
                : delta < 0
                  ? "fall"
                  : "unchanged",
      };
    });
}
