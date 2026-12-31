"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Bookmark, Plus, Star, ThumbsUp } from "lucide-react";
import { z } from "zod";
import { AccountError, request } from "../../services/account";
import { uuid } from "../../lib/charts";

const controls = {
  follow: ["Follow", "Following", Plus],
  like: ["Like", "Liked", ThumbsUp],
  favourite: ["Favourite", "Favourited", Star],
  save: ["Save", "Saved", Bookmark],
} as const;
type Action = keyof typeof controls;
type Subject = { kind: "artist" | "song"; id: string };
const actions = {
  artist: ["follow", "like", "favourite"],
  song: ["like", "save"],
} as const;
const page = z.object({
  items: z.array(z.object({ id: uuid })),
  next_cursor: z.string(),
});

// The public counters do not identify supporters. Only an exhausted private
// collection proves absence, and an interrupted read must remain retryable.
async function contains(
  { kind, id }: Subject,
  action: Action,
  signal: AbortSignal,
) {
  const query = new URLSearchParams({ type: kind, action });
  const seen = new Set<string>();
  while (true) {
    const data = page.parse(
      await request("me/library?" + query, "GET", undefined, signal),
    );
    if (data.items.some((item) => item.id === id)) return true;
    if (!data.next_cursor) return false;
    if (seen.has(data.next_cursor)) throw new Error();
    seen.add(data.next_cursor);
    query.set("cursor", data.next_cursor);
  }
}

const totals = z.object({
  likes: z.number().int().nonnegative().optional(),
  followers: z.number().int().nonnegative().optional(),
});
function Counts({ kind, id }: { kind: Subject["kind"]; id: string }) {
  const [data, show] = useState<z.infer<typeof totals>>();
  useEffect(() => {
    const controller = new AbortController();
    request(
      "engagement/" + kind + "/" + id,
      "GET",
      undefined,
      controller.signal,
    )
      .then((raw) => {
        if (!controller.signal.aborted) show(totals.parse(raw));
      })
      .catch(() => {});
    return () => controller.abort();
  }, [kind, id]);
  const labels = [];
  if (data?.followers !== undefined)
    labels.push(
      data.followers + (data.followers === 1 ? " follower" : " followers"),
    );
  if (data?.likes !== undefined)
    labels.push(data.likes + (data.likes === 1 ? " like" : " likes"));
  return labels.length ? (
    <p aria-label="Public engagement">{labels.join(" · ")}</p>
  ) : null;
}
export function ConnectedActions({
  kind,
  id,
  signedIn,
  counts,
}: Subject & { signedIn: boolean; counts: boolean }) {
  const [states, setStates] = useState<Partial<Record<Action, boolean>>>({});
  const [guest, setGuest] = useState(false);
  const [error, warn] = useState("");
  const [reload, retry] = useState(0);
  const [busy, pending] = useState(false);
  useEffect(() => {
    if (!signedIn) return;
    const controller = new AbortController();
    const { signal } = controller;
    async function load(action: Action) {
      try {
        const active = await contains({ kind, id }, action, signal);
        if (!signal.aborted) setStates((old) => ({ ...old, [action]: active }));
      } catch (e) {
        if (signal.aborted) return;
        if (e instanceof AccountError && e.status === 401) setGuest(true);
        else warn("Some library actions are unavailable.");
      }
    }
    actions[kind].forEach(load);
    return () => controller.abort();
  }, [kind, id, reload, signedIn]);
  async function toggle(action: Action) {
    if (busy || states[action] === undefined) return;
    pending(true);
    const next = !states[action];
    try {
      const response = await request(
        ["me/library", action, kind, id].join("/"),
        next ? "PUT" : "DELETE",
      );
      if (response !== null) throw new Error();
      setStates((old) => ({ ...old, [action]: next }));
      if (action === "like" || action === "follow") refresh((n) => n + 1);
      if (actions[kind].every((key) => states[key] !== undefined)) warn("");
    } catch (e) {
      if (e instanceof AccountError && e.status === 401) setGuest(true);
      else
        warn(
          e instanceof AccountError && [403, 429].includes(e.status)
            ? e.message
            : "Could not confirm the change. Refresh your library to check.",
        );
    } finally {
      pending(false);
    }
  }
  const [revision, refresh] = useState(0);
  const publicTotals = counts && <Counts key={revision} kind={kind} id={id} />;
  if (!signedIn || guest)
    return (
      <>
        {publicTotals}
        <p>
          <Link href="/sign-in">
            Sign in to{" "}
            {kind === "artist"
              ? "follow, like or favourite this artist"
              : "like or save this song"}{" "}
            →
          </Link>
        </p>
      </>
    );
  return (
    <>
      {publicTotals}
      <div className="actions">
        {actions[kind].map((action) => {
          const [label, selected, Icon] = controls[action];
          const active = states[action];
          return (
            <button
              key={action}
              disabled={busy || active === undefined}
              aria-pressed={active}
              onClick={() => toggle(action)}
            >
              <Icon />
              {active ? selected : label}
            </button>
          );
        })}
      </div>
      {error && (
        <div role="alert">
          {error}
          <button
            disabled={busy}
            onClick={() => {
              warn("");
              setStates({});
              retry((n) => n + 1);
            }}
          >
            Refresh library
          </button>
        </div>
      )}
    </>
  );
}
