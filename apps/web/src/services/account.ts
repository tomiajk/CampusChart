import { z } from "zod";
import { uuid } from "../lib/charts";
import type { Account } from "../features/account/model";

export class AccountError extends Error {
  constructor(
    public status: number,
    message: string,
    public readonly requestId?: string,
  ) {
    super(message);
  }
}
const messages: Record<number, string> = {
  401: "Your code or session is invalid or expired. Try again.",
  403: "This action is unavailable for your account.",
  404: "This feature is unavailable right now.",
  409: "These details changed or the name is taken. Check your profile before trying again.",
  422: "Check the details and try again.",
  429: "Too many attempts. Wait a minute before trying again.",
};
// The deployment routes /v1 directly to Go. Secure cookies stay in the browser.
export async function request(
  path: string,
  method = "GET",
  body?: object,
  signal?: AbortSignal,
  staffReference?: string,
  approvalId?: string,
) {
  // Staff audit headers carry only a case reference. The private reason stays in the body.
  const moderation =
    method === "POST" &&
    path.match(/^staff\/cases\/([\da-f-]{36})\/(?:transitions|decisions)$/i);
  let response: Response;
  try {
    response = await fetch("/v1/" + path, {
      method,
      credentials: "same-origin",
      mode: "same-origin",
      redirect: "error",
      cache: "no-store",
      signal:
        signal ?? AbortSignal.timeout(body instanceof Blob ? 70000 : 12000),
      headers: {
        ...(approvalId &&
        ((method === "POST" &&
          /^staff\/awards\/[1-9]\d*\/revoke$/.test(path)) ||
          (method === "PATCH" &&
            /^admin\/artists\/[\da-f-]{36}$/i.test(path) &&
            body &&
            "action" in body &&
            body.action === "suspend"))
          ? { "X-CC-Approval": uuid.parse(approvalId) }
          : {}),
        ...(staffReference &&
        (path.startsWith("staff/") ||
          /^admin\/(?:institutions|media|artists)(?:\/|$)/.test(path))
          ? { "X-CC-Reason": staffReference }
          : {}),
        ...(moderation ? { "X-CC-Reason": "case-" + moderation[1] } : {}),
        ...(method === "GET" ? {} : { "X-CC-Request": "1" }),
        ...(body
          ? {
              "Content-Type":
                body instanceof Blob ? body.type : "application/json",
            }
          : {}),
      },
      body:
        body instanceof Blob ? body : body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new AccountError(
      0,
      "Could not reach CampusCharts. Check your connection and try again.",
    );
  }
  // Deletion and institution requests return an empty 202. Other 202
  // responses (including identity challenges) still require their payload.
  if (
    response.status === 202 &&
    ((path === "me" && method === "DELETE") ||
      (path === "me/institution-requests" && method === "POST"))
  )
    return null;
  const data =
    response.status === 204 ? null : await response.json().catch(() => null);
  if (response.status === 409 && data?.code === "device_limit") return data;
  // Only expose the server's opaque trace ID. Never copy arbitrary error data.
  const header = response.headers.get("X-Request-ID");
  const requestId =
    header && /^[0-9a-f]{32}$/.test(header) ? header : undefined;
  if (!response.ok)
    throw new AccountError(
      response.status,
      messages[response.status] ??
        "CampusCharts is unavailable. Try again later.",
      requestId,
    );
  if (response.status !== 204 && !data)
    throw new AccountError(
      0,
      "Unexpected response. Please try again.",
      requestId,
    );
  return data;
}
const owner = z.object({
  role: z.enum(["fan", "artist"]),
  username: z.string(),
  version: z.number().int().nonnegative(),
  institution_id: z.string(),
  artist_id: uuid.optional(),
  inactive_since: z.string().nullish(),
  has_artist: z.boolean().optional(),
  picture_id: z.union([uuid, z.literal("")]).optional(),
  cover_id: z.union([uuid, z.literal("")]).optional(),
  privacy: z.record(z.string(), z.boolean()).optional(),
  suspended: z.boolean(),
  details: z
    .object({
      streaming_links: z.record(z.string(), z.string()).optional(),
      primary_genre: z.string().optional(),
      biography: z.string().optional(),
    })
    .nullish(),
});
export function toAccount(data: unknown): Account {
  const p = owner.parse(data);
  return {
    version: p.version,
    privacy: p.privacy,
    role: p.role,
    name: p.username,
    photo: p.picture_id ? "/v1/me/media/" + p.picture_id : undefined,
    cover: p.cover_id ? "/v1/me/media/" + p.cover_id : undefined,
    campus: p.institution_id,
    genre: p.details?.primary_genre ?? "",
    bio: p.details?.biography ?? "",
    artistId: p.artist_id,
    streaming: p.details?.streaming_links,
  };
}
async function role() {
  return z
    .object({ role: z.enum(["admin", "artist", "fan"]) })
    .parse(await request("me/role")).role;
}
export async function currentIdentity() {
  const activeRole = await role().catch(async (e) => {
    if (!(e instanceof AccountError) || e.status !== 401 || !navigator.locks)
      throw e;
    // Recheck inside the lock in case a different tab already rotated both cookies.
    return navigator.locks.request("cc-session-refresh", async () => {
      try {
        return await role();
      } catch (error) {
        if (!(error instanceof AccountError) || error.status !== 401)
          throw error;
        await request("auth/refresh", "POST");
        return role();
      }
    });
  });
  if (typeof window !== "undefined")
    window.dispatchEvent(new CustomEvent("cc:role", { detail: activeRole }));
  if (activeRole === "admin") return "admin" as const;
  if (activeRole === "artist")
    return toAccount(await request("me/profiles/artist"));
  const profile = owner.parse(await request("me/profiles/fan"));
  if (!profile.version) return null;
  if (profile.has_artist === false) return toAccount(profile);
  try {
    const artist = owner.parse(await request("me/profiles/artist"));
    if (artist.inactive_since)
      return {
        ...toAccount(profile),
        inactiveSince: artist.inactive_since,
        inactiveCampus: artist.institution_id,
      };
    return toAccount(artist);
  } catch (e) {
    // Older servers omit has_artist and require a lookup to distinguish a fan.
    if (
      profile.has_artist === undefined &&
      e instanceof AccountError &&
      e.status === 404
    )
      return toAccount(profile);
    throw e;
  }
}
export async function currentAccount() {
  const result = await currentIdentity();
  return result === "admin" ? null : result;
}
export const challenge = z.object({ challenge_id: uuid });
export const loginResult = z.union([
  z.object({ account_id: uuid, session_id: uuid }),
  z.object({ next: z.literal("factor"), proof: z.string() }),
  z.object({
    code: z.literal("device_limit"),
    proof: z.string(),
    sessions: z.array(
      z.object({ id: uuid, device: z.string(), last_used: z.string() }),
    ),
  }),
]);
export const schools = z.object({
  items: z.array(
    z.object({ id: uuid, name: z.string(), initials: z.string() }),
  ),
  next_cursor: z.string(),
});
export const suggestions = z.object({
  sections: z.object({
    directory: z
      .array(
        z.object({ id: uuid, name: z.string(), kind: z.literal("artist") }),
      )
      .optional(),
  }),
});
