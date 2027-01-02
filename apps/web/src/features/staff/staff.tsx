"use client";
import { Loading } from "../../components/loading";
import { StaffNav } from "./nav";

import Link from "next/link";
import { useEffect, useState } from "react";
import { uuid } from "../../lib/charts";
import { AccountError, request } from "../../services/account";
import {
  detail,
  queue,
  transitions,
  update,
  words,
  type Command,
  type Case,
  type Row,
} from "./model";
import { apply, preview, reset } from "./sample";
import { Session } from "./session";
import { Queue } from "./queue";
import { Review } from "./review";

type View = "Overview" | "Cases" | "Appeals" | "Review";
const path = "staff/cases";

export function Staff({
  view,
  id,
  sample,
}: {
  view: View;
  id?: string;
  sample: boolean;
}) {
  const [rows, list] = useState<Row[]>();
  const [item, open] = useState<Case>();
  const [revision, reload] = useState(0);
  const [busy, wait] = useState(false);
  const [message, say] = useState("");
  const [error, warn] = useState("");
  const [login, authenticate] = useState(false);
  function clear() {
    open(undefined);
    list(undefined);
    authenticate(false);
    warn("");
  }
  function refresh() {
    clear();
    reload((n) => n + 1);
  }
  function fail(e: unknown) {
    open(undefined);
    list(undefined);
    const status = e instanceof AccountError ? e.status : 0;
    authenticate(!sample && (status === 401 || status === 403));
    warn(
      status === 401
        ? "Sign in to access staff tools."
        : status === 403
          ? "Staff access or fresh verification is required. Check your queue permissions."
          : status === 409
            ? "This case changed or the action is no longer eligible. Refresh before reviewing again."
            : status === 404
              ? "This case or moderation feature is unavailable."
              : "Could not confirm the current case state. Refresh before continuing.",
    );
  }

  useEffect(() => {
    let active = true;
    async function read() {
      if (id && !uuid.safeParse(id).success) throw Error();
      const result = sample
        ? preview(id)
        : await request(id ? path + "/" + id : path);
      if (!active) return;
      if (id) {
        const data = detail.parse(result);
        if (data.id !== id) throw Error();
        open(data);
      } else list(queue.parse(result).items);
    }
    read().catch((e) => {
      if (active) fail(e);
    });
    return () => {
      active = false;
    };
  }, [revision, id, sample]);

  async function save(cmd: Command) {
    if (!item || busy) return;
    wait(true);
    say("");
    try {
      const suffix = transitions.includes(cmd.action)
        ? "transitions"
        : "decisions";
      const next = update.parse(
        sample
          ? apply(item.id, cmd)
          : await request(path + "/" + item.id + "/" + suffix, "POST", cmd),
      );
      if (next.id !== item.id || next.version <= item.version) throw Error();
      say("Review saved · " + words(next.state));
      // A proposal or recusal may end our access. Do not automatically read
      // restricted evidence again after the case has left our assignment.
      if (
        [
          "pending_approval",
          "handed_off",
          "closed",
          "dismissed",
          "resolved",
          "released",
        ].includes(next.state) ||
        cmd.action === "recuse" ||
        cmd.action === "remand"
      )
        clear();
      else refresh();
    } catch (e) {
      fail(e);
    } finally {
      wait(false);
    }
  }
  async function logout() {
    wait(true);
    clear();
    say("");
    try {
      await request("staff/session", "DELETE");
      window.location.replace("/account");
    } catch {
      warn("Staff sign-out could not be confirmed. Try again.");
      wait(false);
    }
  }
  return (
    <article className="personal staffCC">
      <small>
        {sample
          ? "Staff preview · Fictional cases only"
          : "Staff workspace · Confidential"}
      </small>
      <h1>Moderation dashboard</h1>
      <StaffNav active={view === "Review" ? "Cases" : view} />
      <div className="staffTools">
        <button
          className="dashButton"
          disabled={busy}
          onClick={() => {
            say("");
            refresh();
          }}
        >
          Refresh
        </button>
        {sample ? (
          <button
            className="dashButton"
            disabled={busy}
            onClick={() => {
              reset();
              say("");
              refresh();
            }}
          >
            Reset preview
          </button>
        ) : (
          <button className="dashButton" disabled={busy} onClick={logout}>
            End staff session
          </button>
        )}
      </div>
      {message && <p role="status">{message}</p>}
      {error && <p role="alert">{error}</p>}
      {login && (
        <>
          <Link className="lineCC" href="/sign-in">
            Account sign-in ›
          </Link>
          <Session />
        </>
      )}
      {!error && !rows && !item && !message && (
        <Loading label="Loading moderation…" overlay />
      )}
      {rows && view !== "Review" && <Queue view={view} items={rows} />}
      {item && (
        <Review
          key={item.id + ":" + item.version}
          item={item}
          save={save}
          busy={busy}
          sample={sample}
        />
      )}
      {id && (
        <Link prefetch={false} href="/staff/moderation" className="lineCC">
          Back to cases ›
        </Link>
      )}
    </article>
  );
}
