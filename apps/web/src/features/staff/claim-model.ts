import { z } from "zod";
import { uuid } from "../../lib/charts";
import { reference } from "./access";
export const claim = z.object({
  id: uuid,
  song: uuid,
  artist: uuid,
  version: z.int().positive(),
  provider: z.enum(["youtube", "spotify", "apple", "soundcloud", "audiomack"]),
  recording: z.string().min(1),
  url: z.string(),
  state: z.enum(["pending", "disputed", "confirmed", "unavailable"]),
  evidence: z.string(),
  declared_at: z.iso.datetime({ offset: true }),
  reports: z
    .array(z.enum(["ownership", "incorrect", "broken", "private"]))
    .nullable()
    .transform((r) => r ?? []),
});
export const queue = claim.array().max(50);
export type Claim = z.infer<typeof claim>;
export const choices = {
  confirmed: "Confirm attribution",
  evidence_required: "Request evidence",
  disputed: "Mark disputed",
  unavailable: "Mark unavailable",
  rejected: "Reject claim",
  revoked: "Revoke link",
};
export type Choice = keyof typeof choices;

// Only open canonical recording URLs matching the identity under review.
export function destination({ provider, recording: r, url }: Claim) {
  if (
    provider === "youtube" &&
    /^[\w-]{11}$/.test(r) &&
    ["www", "music"].some(
      (host) => url === "https://" + host + ".youtube.com/watch?v=" + r,
    )
  )
    return url;
  if (
    provider === "spotify" &&
    /^[a-zA-Z0-9]{22}$/.test(r) &&
    url === "https://open.spotify.com/track/" + r
  )
    return url;
  if (
    provider === "apple" &&
    /^https:\/\/music\.apple\.com\/[a-z]{2}\/song\/[1-9]\d{0,18}$/.test(url) &&
    url.endsWith("/" + r)
  )
    return url;
  if (
    (provider === "soundcloud" || provider === "audiomack") &&
    /^[a-z0-9][a-z0-9._-]{0,149}\/[a-z0-9][a-z0-9._-]{0,149}$/.test(r)
  ) {
    const path = provider === "audiomack" ? r.replace("/", "/song/") : r;
    if (url === "https://" + provider + ".com/" + path) return url;
  }
}
export function key(c: Claim) {
  return c.provider + ":" + c.recording;
}
export function competing(rows: Claim[], c: Claim) {
  return rows.filter((other) => key(other) === key(c) && other.song !== c.song);
}
export function command(c: Claim, action: string, reason: string, ref: string) {
  const decision = z.enum(choicesKeys).parse(action);
  if (decision === "confirmed" && !destination(c)) throw Error();
  return {
    path: "staff/links/" + uuid.parse(c.id) + "/decisions",
    body: {
      version: c.version,
      decision,
      reason: z.string().trim().min(1).max(1000).parse(reason),
    },
    ref: reference.parse(ref),
  };
}
const choicesKeys = Object.keys(choices) as Choice[];
const fake = (n: number) =>
  "00000000-0000-4000-8000-" + String(n).padStart(12, "0");
export function examples() {
  return queue.parse(
    ["pending", "disputed", "confirmed", "unavailable"].map((state, i) => ({
      id: fake(i + 1),
      song: fake(i + 5),
      artist: fake(i + 9),
      version: i + 1,
      state,
      declared_at: "2026-12-1" + i + "T10:00:00Z",
      provider: i < 2 ? "youtube" : "soundcloud",
      recording: i < 2 ? "example0001" : "demo/track-" + i,
      url:
        i < 2
          ? "https://www.youtube.com/watch?v=example0001"
          : "https://soundcloud.com/demo/track-" + i,
      evidence:
        i === 0
          ? "Label permission supplied for the original recording."
          : i === 1
            ? "Uploader identifies this version as a remix."
            : "",
      reports:
        i === 1 ? ["ownership"] : i === 2 ? ["broken", "incorrect"] : null,
    })),
  );
}
export function simulate(rows: Claim[], c: Claim, choice: Choice) {
  return rows.flatMap((row): Claim[] =>
    row.id !== c.id
      ? [row]
      : choice === "disputed" || choice === "unavailable"
        ? [{ ...row, version: row.version + 1, reports: [], state: choice }]
        : [],
  );
}
