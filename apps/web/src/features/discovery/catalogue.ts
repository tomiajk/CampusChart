import { artists, sample } from "../charts/sample";
import { genre, campus, songs } from "../details/fixtures";
export type Item = {
  id: string;
  name: string;
  kind: "artist" | "song" | "institution" | "genre";
  subtitle?: string;
  tile?: number;
};
export type Sections = Record<string, Item[]>;
export const types = {
  all: "All",
  artist: "Artists",
  song: "Songs",
  institution: "Campuses",
};
export const fold = (s: string) =>
  s
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
const schools = [
  "Federal University of Technology, Akure",
  "University of Lagos",
  "Obafemi Awolowo University",
];
export const campuses: Item[] = schools.map((subtitle, i) => ({
  id: campus(i),
  name: campus(i),
  subtitle,
  kind: "institution",
}));
export const genres: Item[] = [...new Set(genre)].map((name) => ({
  name,
  id: name,
  kind: "genre",
}));
const people: Item[] = artists.map((name, tile) => ({
  name,
  tile,
  id: "sample-" + tile,
  kind: "artist",
  subtitle: genre[tile] + " · " + campus(tile),
}));
export function campusPicks(school: string) {
  return people.filter((item) => campus(item.tile!) === school);
}
const tracks = songs.flatMap((titles, tile) =>
  titles.map((name, j) => ({
    name,
    tile,
    id: "sample-" + tile + (j ? "-" + j : ""),
    kind: "song" as const,
    track: j,
    subtitle: artists[tile] + " · " + campus(tile),
  })),
);
export function sampleResults(
  q: string,
  style: string,
  school: string,
  type: string,
): Sections {
  const query = fold(q);
  const matches = (item: Item) => {
    const i = item.tile;
    if (i === undefined)
      return (
        !style &&
        (!school || item.id === school) &&
        fold(item.name + " " + item.subtitle).includes(query)
      );
    return (
      (!school || campus(i) === school) &&
      (!style || genre[i] === style) &&
      [item.name, artists[i], campus(i), schools[i % 3], genre[i]].some((s) =>
        fold(s).includes(query),
      )
    );
  };
  if (!query && !style && !school && type === "all") {
    const rising = sample(false)
      .filter((r) => r.movement === "rise")
      .map((r) => ({
        ...people[r.tile!],
        subtitle: "↑ " + r.position_change + " · " + campus(r.tile!),
      }));
    return {
      "Rising artists": rising,
      // The prototype dates the second tracks of non-studio artists in descending order.
      "New releases": tracks
        .filter((t) => t.track === 1 && t.tile !== 0)
        .slice(0, 5),
      "Explore campuses": campuses,
    };
  }
  return Object.fromEntries(
    Object.entries({ artist: people, song: tracks, institution: campuses })
      .filter(([kind]) => type === "all" || type === kind)
      .map(([kind, items]) => [
        types[kind as keyof typeof types],
        items.filter(matches),
      ]),
  );
}
