"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { z } from "zod";
import { uuid } from "../../../lib/charts";
import { request, AccountError } from "../../../services/account";
import { StaffNav } from "../../../features/staff/nav";
import { Reference } from "../../../features/staff/grants";
import { Session } from "../../../features/staff/session";

const state = z
  .object({
    version: z.number().int(),
    suspended: z.boolean(),
    artist_verified: z.boolean(),
    official_institution: z.boolean(),
  })
  .strict();
const actions = [
  "verify",
  "unverify",
  "decline",
  "official",
  "unofficial",
  "suspend",
  "reinstate",
] as const;

export default function Artists() {
  const [id, setId] = useState("");
  const [current, show] = useState<z.infer<typeof state>>();
  const [busy, wait] = useState(false);
  const [denied, deny] = useState(false);
  const [message, say] = useState("");
  const [proposal, share] = useState("");
  const path = "admin/artists/" + id;
  const [queue, setQueue] = useState<{ id: string; username: string }[]>([]);
  const [queueStatus, report] = useState("Loading verification requests…");
  async function refresh() {
    try {
      const data = z
        .object({
          items: z.array(z.object({ id: uuid, username: z.string() })),
        })
        .parse(await request("admin/artists"));
      setQueue(data.items);
      report(data.items.length ? "" : "No pending requests.");
    } catch (e) {
      setQueue([]);
      report("Verification requests unavailable.");
      if (e instanceof AccountError && [401, 403].includes(e.status))
        deny(true);
    }
  }
  useEffect(() => {
    void refresh();
  }, []);

  function failure(e: unknown) {
    show(undefined);
    if (e instanceof AccountError) {
      deny([401, 403].includes(e.status));
      if (e.status === 409)
        return say(
          "The version or approval is no longer valid. Load the artist again.",
        );
      if (e.status === 404) return say("Artist not found.");
    }
    say("Could not confirm artist status. Check access and reload the artist.");
  }
  async function lookup(target: string) {
    if (busy) return;
    setId(target);
    show(undefined);
    say("");
    share("");
    deny(false);
    if (!uuid.safeParse(target).success)
      return say("Enter a valid artist UUID.");
    wait(true);
    try {
      show(state.parse(await request("admin/artists/" + target)));
    } catch (e) {
      failure(e);
    } finally {
      wait(false);
    }
  }
  async function decide(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!current || busy) return;
    const form = new FormData(
      e.currentTarget,
      (e.nativeEvent as SubmitEvent).submitter,
    );
    const selected = z.enum(actions).safeParse(form.get("action"));
    if (!selected.success) return say("Choose an action.");
    const action = selected.data;
    const approval = String(form.get("approval") ?? "").trim();
    if (approval && !uuid.safeParse(approval).success)
      return say("Enter a valid approval UUID.");
    wait(true);
    say("");
    share("");
    try {
      const result = await request(
        path,
        "PATCH",
        { version: current.version, action },
        undefined,
        String(form.get("reference")),
        approval || undefined,
      );
      if (result !== null) {
        share(z.object({ approval_id: uuid }).parse(result).approval_id);
        say(
          "Suspension pending. A different moderator must use the same artist, version and audit reference within 24 hours.",
        );
      } else {
        show(state.parse(await request(path)));
        say("Artist status updated.");
        void refresh();
      }
    } catch (e) {
      failure(e);
    } finally {
      wait(false);
    }
  }
  return (
    <article className="personal staffCC staffSingle">
      <StaffNav active="Artist administration" />
      <section className="joinForm">
        <h1>Artist administration</h1>
        <h2>Verification requests</h2>
        <p>
          Review public identity and music links independently before awarding a
          badge. The oldest 50 requests appear first.
        </p>
        <button
          className="dashButton"
          disabled={busy}
          onClick={() => refresh()}
        >
          Refresh requests
        </button>
        <p role="status">{queueStatus}</p>
        {queue.map((item) => (
          <button
            type="button"
            className="lineCC"
            key={item.id}
            disabled={busy}
            onClick={() => lookup(item.id)}
          >
            Review {item.username}
          </button>
        ))}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void lookup(id);
          }}
        >
          <fieldset disabled={busy}>
            <label>
              Artist ID
              <input
                required
                disabled={busy}
                value={id}
                onChange={(e) => {
                  setId(e.target.value.trim().toLowerCase());
                  show(undefined);
                  say("");
                  share("");
                }}
              />
            </label>
            <button>Load artist</button>
          </fieldset>
        </form>
        {denied && <Session />}
        {current && (
          <>
            <h2>Version {current.version}</h2>
            <Link
              href={"/artists/" + id}
              target="_blank"
              rel="noopener noreferrer"
            >
              Inspect public artist profile ↗
            </Link>
            <p>
              {current.suspended ? "Suspended" : "No administrative suspension"}{" "}
              · {current.artist_verified ? "Verified" : "Unverified"} ·{" "}
              {current.official_institution
                ? "Official institution"
                : "No official institution status"}
            </p>
            <form key={current.version} onSubmit={decide}>
              <fieldset disabled={busy}>
                <Reference />
                <button
                  name="action"
                  type="submit"
                  value={current.artist_verified ? "unverify" : "verify"}
                >
                  {current.artist_verified
                    ? "Remove verification"
                    : "Verify artist"}
                </button>
                {!current.artist_verified &&
                  queue.some((item) => item.id === id) && (
                    <button type="submit" name="action" value="decline">
                      Decline request
                    </button>
                  )}
                <button
                  name="action"
                  type="submit"
                  value={
                    current.official_institution ? "unofficial" : "official"
                  }
                >
                  {current.official_institution
                    ? "Remove official status"
                    : "Mark official institution"}
                </button>
              </fieldset>
            </form>
            <form key={"status" + current.version} onSubmit={decide}>
              <fieldset disabled={busy}>
                <Reference />
                <input
                  type="hidden"
                  name="action"
                  value={current.suspended ? "reinstate" : "suspend"}
                />
                {!current.suspended && (
                  <label>
                    Approval ID
                    <input name="approval" />
                    <small>
                      Leave empty to propose suspension. Enter another
                      moderator’s proposal ID to approve it.
                    </small>
                  </label>
                )}
                <button>
                  {current.suspended ? "Reinstate artist" : "Submit suspension"}
                </button>
              </fieldset>
            </form>
          </>
        )}
        <p role="status">{message}</p>
        {proposal && (
          <p>
            Approval ID <code>{proposal}</code>
          </p>
        )}
      </section>
    </article>
  );
}
