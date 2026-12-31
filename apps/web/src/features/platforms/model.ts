import { z } from "zod";
export const initial = { YouTube: "Connected", SoundCloud: "Expired" } as const;
export const platforms = [
  ["spotify", "Spotify", "≋", "open.spotify.com/artist/…"],
  ["apple", "Apple Music", "♫", "music.apple.com/ng/artist/…"],
  ["youtube", "YouTube / YouTube Music", "▶", "youtube.com/@artist"],
  ["soundcloud", "SoundCloud", "☁", "soundcloud.com/artist"],
  ["audiomack", "Audiomack", "〽", "audiomack.com/artist"],
] as const;

export const channel = /^UC[\w\-]{22}$/;
export const channels = z.array(
  z.object({
    id: z.uuid(),
    provider: z.literal("youtube"),
    external_id: z.string().regex(channel),
    primary_account: z.boolean(),
    state: z.enum(["connected", "expired"]),
  }),
);
export type Grant = z.infer<typeof channels>[number];

export function consentURL(data: unknown) {
  const { authorization_url } = z
    .object({ authorization_url: z.string() })
    .parse(data);
  const url = new URL(authorization_url);
  if (
    url.origin !== "https://accounts.google.com" ||
    url.pathname !== "/o/oauth2/v2/auth" ||
    url.username ||
    url.password ||
    url.hash
  )
    throw Error();
  return url.href;
}

// Mirror M06's artist resource shapes. Keep query strings out of public links.
export function profileURL(key: string, raw: string) {
  if (raw.length > 2048 || /[\\#\s]/.test(raw) || !raw.startsWith("https://"))
    return;
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return;
  }
  if (
    u.username ||
    u.password ||
    u.port ||
    u.searchParams.has("secret_token") ||
    u.searchParams.has("list") ||
    u.searchParams.has("i")
  )
    return;
  const host = u.hostname.replace(/^www\./, "");
  const path = u.pathname.replace(/\/$/, "");
  if (
    key === "spotify" &&
    u.hostname === "open.spotify.com" &&
    /^\/artist\/[a-zA-Z0-9]{22}$/.test(path)
  )
    return u.origin + path;
  if (key === "apple" && u.hostname === "music.apple.com") {
    const match = path.match(
      /^\/([a-z]{2})\/artist\/(?:[a-zA-Z0-9][\w.-]{0,149}\/)?([1-9]\d{0,18})$/,
    );
    if (match) return u.origin + "/" + match[1] + "/artist/" + match[2];
  }
  if (
    key === "youtube" &&
    ["youtube.com", "music.youtube.com"].includes(host) &&
    /^\/(?:@[a-zA-Z0-9][\w.-]{0,149}|channel\/UC[\w-]{22})$/.test(path)
  )
    return "https://www.youtube.com" + path;
  if (
    (key === "soundcloud" || key === "audiomack") &&
    host === key + ".com" &&
    /^\/[a-zA-Z0-9][\w.-]{0,149}$/.test(path) &&
    !/^\/(discover|search|sets|you|stream|upload|charts|stations|playlists|tracks|pages|settings|login|redirect|users|albums|genres|tags|feed|trending|songs)$/i.test(
      path,
    )
  )
    return "https://" + host + path;
}
