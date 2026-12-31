import { tracks } from "./tracks";
import { releaseAlerts } from "../notifications/sample";
import { getDemo, saveDemo } from "../account/demo";
import { songs } from "../charts/sample";
import { type DemoSong, type Terms } from "./model";

export const examples: Terms = [
  "Afrofusion",
  "Afrobeats",
  "Alté",
  "Hip-hop",
  "R&B",
  "Soul",
  "Pop",
  "Gospel",
  "Amapiano",
  "English",
  "Yoruba",
  "Igbo",
  "Hausa",
  "Pidgin",
].map((name, i) => ({
  id: i + 1,
  kind: i < 9 ? "genre" : "language",
  name,
  retired: false,
}));
export function catalogue() {
  const saved = getDemo();
  if (!saved?.active || saved.role !== "artist") throw Error();
  return (
    saved.studio ??
    songs[0].map((title, i): DemoSong => {
      const metadata = {
        title,
        genres: [1],
        languages: [10],
        explicit: false,
        release_date: ["2026-10-09", "2026-09-18", "2026-08-21"][i],
        version_type: "original",
        copyright_owner: saved.name,
      };
      return {
        fixture: i,
        id: "00000000-0000-4000-8000-00000000000" + i,
        version: 1,
        head: 1,
        published: 1,
        archived: false,
        metadata,
        approved: metadata,
        submissions: [],
        links:
          i === 0
            ? tracks
                .filter((t) => t.title === title)
                .map((t, j) => ({
                  id: "10000000-0000-4000-8000-00000000000" + j,
                  provider: t.provider,
                  url: t.url,
                  version: 1,
                  state: "confirmed",
                }))
            : [],
      };
    })
  );
}
export function storeSong(next: DemoSong, expected: number) {
  const saved = getDemo();
  const list = catalogue();
  const current = list.find((x) => x.id === next.id);
  if (!saved || (current?.version ?? 0) !== expected)
    throw Error("Reload before saving.");
  const names = [next.metadata.title?.toLowerCase()];
  if (
    list.some(
      (x) =>
        x.id !== next.id &&
        [x.metadata.title, x.approved?.title].some(
          (t) => t && names.includes(t.toLowerCase()),
        ),
    )
  )
    throw new Error(
      "Use a unique title or link a version to the existing song.",
    );
  if (
    list.some(
      (x) =>
        x.id !== next.id &&
        x.links.some((l) => next.links.some((n) => n.url === l.url)),
    )
  )
    throw new Error("This recording is already linked to another song.");
  saveDemo({
    ...releaseAlerts(saved, current, next),
    studio: [next, ...list.filter((x) => x.id !== next.id)],
  });
}
// Preview only. Configured accounts always use the Go normalizer and ownership review.
export function destination(raw: string) {
  const url = new URL(raw);
  if (url.protocol !== "https:" || url.username || url.password || url.port)
    throw Error();
  if (
    url.searchParams.has("list") ||
    url.searchParams.has("secret_token") ||
    url.searchParams.getAll("v").length > 1 ||
    url.searchParams.getAll("i").length > 1 ||
    raw.includes("\\")
  )
    throw Error();
  const host = url.hostname.replace(/^www\./, ""),
    path = url.pathname.replace(/\/$/, "");
  if (host === "open.spotify.com") {
    const key = path.match(
      /^\/(?:intl-[a-z]+\/)?track\/([a-zA-Z0-9]{22})$/,
    )?.[1];
    if (key)
      return {
        provider: "Spotify",
        url: "https://open.spotify.com/track/" + key,
      };
  }
  if (
    ["youtube.com", "music.youtube.com", "m.youtube.com", "youtu.be"].includes(
      host,
    )
  ) {
    const key =
      host === "youtu.be"
        ? path.slice(1)
        : path === "/watch"
          ? url.searchParams.get("v")
          : path.match(/^\/(?:shorts|embed)\/([^/]+)$/)?.[1];
    if (key && /^[\w-]{11}$/.test(key))
      return {
        provider: "YouTube",
        url: "https://www.youtube.com/watch?v=" + key,
      };
  }
  if (host === "music.apple.com") {
    const key =
      path.match(/^\/(?:[a-z]{2}\/)?song\/(?:[^/]+\/)?(\d+)$/)?.[1] ||
      (/\/album\/[^/]+\/\d+$/.test(path) && url.searchParams.get("i"));
    if (key && /^\d+$/.test(key))
      return {
        provider: "Apple Music",
        url: "https://music.apple.com/song/" + key,
      };
  }
  if (
    host === "soundcloud.com" &&
    /^\/(?!discover\/|search\/|you\/|sets\/)[\w-]+\/(?!sets$|likes$|reposts$|tracks$)[\w-]+$/.test(
      path,
    )
  )
    return {
      provider: "SoundCloud",
      url: "https://soundcloud.com" + path.toLowerCase(),
    };
  if (host === "audiomack.com" && /^\/[\w-]+\/song\/[\w-]+$/.test(path))
    return {
      provider: "Audiomack",
      url: "https://audiomack.com" + path.toLowerCase(),
    };
  throw Error();
}
