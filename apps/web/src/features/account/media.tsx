"use client";
import { useEffect, useState } from "react";
import { z } from "zod";
import { Session } from "../staff/session";
import { request, AccountError } from "../../services/account";
import { Reference } from "../staff/grants";

const page = z.object({
  items: z.array(
    z.object({
      id: z.string().uuid(),
      kind: z.enum(["fan", "artist", "cover"]),
      state: z.enum(["pending", "approved"]),
    }),
  ),
  next_cursor: z.string(),
});
export function Drafts({
  role,
  choose,
  cancel,
}: {
  role?: "artist" | "fan";
  cancel?: (id: string) => void;
  choose?: (key: "photo" | "cover", id: string) => void;
}) {
  const base = role ? "me/media" : "admin/media";
  const [data, show] = useState<z.infer<typeof page>>();
  const [cursor, move] = useState("");
  const [epoch, refresh] = useState(0);
  const [error, warn] = useState("");
  const [denied, deny] = useState(false);
  const [busy, wait] = useState(false);
  const [loaded, see] = useState<string[]>([]);
  useEffect(() => {
    const controller = new AbortController();
    request(
      base + (cursor ? "?cursor=" + encodeURIComponent(cursor) : ""),
      "GET",
      undefined,
      controller.signal,
    )
      .then((x) => {
        if (!controller.signal.aborted) show(page.parse(x));
      })
      .catch((e) => {
        if (controller.signal.aborted) return;
        if (!role && e instanceof AccountError && [401, 403].includes(e.status))
          deny(true);
        warn("Cannot load uploads. Check access and refresh.");
      });
    return () => controller.abort();
  }, [base, cursor, epoch]);
  function reload(next = "") {
    deny(false);
    see([]);
    warn("");
    show(undefined);
    move(next);
    refresh((n) => n + 1);
  }
  async function act(id: string, reference?: string) {
    wait(true);
    try {
      await request(
        base + "/" + id + (role ? "" : "/approve"),
        role ? "DELETE" : "POST",
        undefined,
        undefined,
        reference,
      );
      cancel?.(id);
      reload();
    } catch {
      warn("Could not update this upload. Check access and refresh.");
    } finally {
      wait(false);
    }
  }
  if (role && !denied && !error && !data?.items.some(({kind}) => (role === "fan") === (kind === "fan"))) return null;
  return (
    <section>
      <h2>{role ? "Resume an upload" : "Profile media"}</h2>
      {denied && <Session />}
      {error && <p role="alert">{error}</p>}
      {(!role || error) && <button type="button" disabled={busy} onClick={() => reload()}>
        Refresh uploads
      </button>}
      {data?.items.length === 0 && <p>No uploads awaiting action.</p>}
      {data?.items.map(({ id, state, kind }) => {
        if (role && (role === "fan") !== (kind === "fan")) return null;
        const key = kind === "cover" ? "cover" : "photo";
        return (
          <div key={id}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              width={180}
              alt={"Uploaded " + key}
              src={"/v1/" + base + "/" + id}
              onLoad={() => see((ids) => [...ids, id])}
            />
            <p>
              {kind} · {role ? "Ready to use" : state}
            </p>
            {role ? (
              <>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => choose?.(key, id)}
                >
                  Use {key}
                </button>
                <button type="button" disabled={busy} onClick={() => act(id)}>
                  Cancel {key} upload
                </button>
              </>
            ) : (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void act(
                    id,
                    String(new FormData(e.currentTarget).get("reference")),
                  );
                }}
              >
                <Reference />
                <button disabled={busy || !loaded.includes(id)}>
                  Approve {key}
                </button>
              </form>
            )}
          </div>
        );
      })}
      {data?.next_cursor && (
        <button
          type="button"
          disabled={busy}
          onClick={() => reload(data.next_cursor)}
        >
          More uploads
        </button>
      )}
    </section>
  );
}
