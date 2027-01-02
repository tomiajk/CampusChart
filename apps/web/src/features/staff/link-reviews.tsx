"use client";
import { Loading } from "../../components/loading";
import Link from "next/link";
import { useState, useRef, useEffect, type FormEvent } from "react";
import { request, AccountError } from "../../services/account";
import { platforms } from "../platforms/model";
import { artists, tracks } from "../charts/sample";
import { StaffNav } from "./nav";
import { Reference } from "./grants";
import { Session } from "./session";
import { when, words } from "./model";
import {
  choices,
  command,
  competing,
  destination,
  examples,
  key,
  queue,
  simulate,
  type Claim,
} from "./claim-model";

function Recording({
  row: c,
  sample,
  expanded = false,
}: {
  row: Claim;
  sample: boolean;
  expanded?: boolean;
}) {
  const platform = platforms.find(([provider]) => provider === c.provider)!;
  const url = destination(c);
  return (
    <div className={"providerCC " + c.provider}>
      <h2>
        <b aria-hidden>{platform[2]}</b>
        {platform[1]}
      </h2>
      <span className={"grantCC" + (c.state === "confirmed" ? " ok" : "")}>
        {words(c.state)}
      </span>
      <p>Recording · {c.recording}</p>
      {sample ? (
        <h3>
          {tracks[Number(c.id.slice(-1)) - 1]} ·{" "}
          {artists[Number(c.id.slice(-1)) - 1]}
        </h3>
      ) : null}
      <p>Song · {c.song}</p>
      <p>
        Declared {when(c.declared_at)} · Version {c.version}
      </p>
      {expanded && (
        <>
          <p>Artist · {c.artist}</p>
          <p>Claim · {c.id}</p>
          {!sample && (
            <>
              <Link
                href={"/songs/" + c.song}
                prefetch={false}
                target="_blank"
                rel="noreferrer"
                className="lineCC"
              >
                Inspect public song ↗
              </Link>
              <Link
                href={"/artists/" + c.artist}
                prefetch={false}
                target="_blank"
                rel="noreferrer"
                className="lineCC"
              >
                Inspect artist ↗
              </Link>
              {url ? (
                <a
                  className="lineCC"
                  href={url}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Open platform recording ↗
                </a>
              ) : (
                <p role="alert">
                  Recording URL mismatch. Confirmation disabled.
                </p>
              )}
            </>
          )}
          <h3>Private evidence</h3>
          <p>{c.evidence || "None supplied."}</p>
        </>
      )}
      <p>
        Open reports ·{" "}
        {c.reports.length
          ? Array.from(new Set(c.reports))
              .map(
                (tag) =>
                  tag + " × " + c.reports.filter((r) => r === tag).length,
              )
              .join(", ")
          : "None"}
      </p>
    </div>
  );
}

export function LinkReviews({ sample }: { sample: boolean }) {
  const [rows, setRows] = useState<Claim[]>([]),
    [selected, select] = useState<Claim>(),
    [filter, show] = useState("all"),
    [busy, wait] = useState(true),
    [more, setMore] = useState(false),
    [notice, say] = useState(""),
    [error, warn] = useState(""),
    [login, auth] = useState(false),
    [tick, reload] = useState(0);
  const demo = useRef(examples());
  const assigned = useRef(
    new Map(
      demo.current
        .filter((c) => c.state === "confirmed")
        .map((c) => [key(c), c.song]),
    ),
  );
  function clear() {
    setRows([]);
    select(undefined);
    setMore(false);
  }
  function fail(e: unknown) {
    clear();
    wait(false);
    say("");
    const status = e instanceof AccountError ? e.status : 0;
    auth(status === 401 || status === 403);
    warn(
      status === 409
        ? "Claim changed or recording already assigned to another song. Refresh and compare again."
        : status === 401 || status === 403
          ? "Fresh, independent platform review access required."
          : status === 404
            ? "Claim unavailable or ownership review disabled."
            : "Request unconfirmed. Refresh the queue before retrying.",
    );
  }
  function refresh() {
    clear();
    wait(true);
    warn("");
    auth(false);
    reload((n) => n + 1);
  }
  useEffect(() => {
    let active = true;
    const read = sample
      ? Promise.resolve(demo.current)
      : request("staff/links?offset=0");
    read
      .then((data) => {
        if (!active) return;
        const page = queue.parse(data);
        setRows(page);
        setMore(page.length === 50);
        wait(false);
      })
      .catch((e) => {
        if (active) fail(e);
      });
    return () => {
      active = false;
    };
  }, [tick, sample]);
  async function loadMore() {
    wait(true);
    try {
      const page = queue.parse(
        await request("staff/links?offset=" + rows.length),
      );
      const combined = rows.concat(page);
      if (new Set(combined.map((c) => c.id)).size !== combined.length)
        throw new AccountError(409, "");
      setRows(combined);
      setMore(page.length === 50);
      wait(false);
    } catch (e) {
      fail(e);
    }
  }
  async function decide(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!selected || busy) return;
    const data = new FormData(e.currentTarget);
    const field = (name: string) => String(data.get(name) ?? "").trim();
    let cmd;
    try {
      cmd = command(
        selected,
        field("decision"),
        field("reason"),
        field("reference"),
      );
    } catch {
      warn("Check the destination, owner feedback and audit reference.");
      return;
    }
    wait(true);
    warn("");
    try {
      if (sample) {
        if (cmd.body.decision === "confirmed") {
          const owner = assigned.current.get(key(selected));
          if (owner && owner !== selected.song) throw new AccountError(409, "");
          assigned.current.set(key(selected), selected.song);
        }
        demo.current = simulate(rows, selected, cmd.body.decision);
      } else if (
        (await request(cmd.path, "POST", cmd.body, undefined, cmd.ref)) !== null
      )
        throw Error();
      say("Decision recorded · " + words(cmd.body.decision));
      show("all");
      refresh();
    } catch (e) {
      fail(e);
    }
  }
  async function logout() {
    clear();
    say("");
    wait(true);
    try {
      await request("staff/session", "DELETE");
      window.location.replace("/account");
    } catch (e) {
      fail(e);
    }
  }
  const others = selected ? competing(rows, selected) : [];
  const groups = new Map<string, Set<string>>();
  for (const row of rows) {
    const songs = groups.get(key(row)) ?? new Set<string>();
    songs.add(row.song);
    groups.set(key(row), songs);
  }
  const conflicts = rows.filter((c) => groups.get(key(c))!.size > 1);
  const reported = rows.filter((c) => c.reports.length);
  const visible =
    filter === "all"
      ? rows
      : filter === "competing"
        ? conflicts
        : filter === "reported"
          ? reported
          : rows.filter((c) => c.state === filter);
  function inspect(c?: Claim) {
    select(c);
    warn("");
    say("");
  }
  return (
    <article className="personal staffCC adminCC">
      <small>
        {sample
          ? "Staff preview · Fictional claims"
          : "Platform review · Confidential"}
      </small>
      <h1>Platform ownership</h1>
      <StaffNav active="Platform ownership" />
      <div className="staffTools">
        {selected && (
          <button
            className="dashButton"
            disabled={busy}
            onClick={() => inspect()}
          >
            Back to queue
          </button>
        )}
        <button
          className="dashButton"
          disabled={busy}
          onClick={() => {
            say("");
            refresh();
          }}
        >
          Refresh queue
        </button>
        {sample ? (
          <button
            className="dashButton"
            onClick={() => window.location.reload()}
          >
            Reset preview
          </button>
        ) : (
          <button className="dashButton" disabled={busy} onClick={logout}>
            End staff session
          </button>
        )}
      </div>
      {notice && <p role="status">{notice}</p>}
      {error && <p role="alert">{error}</p>}
      {login && <Session />}
      {busy && <Loading label="Checking platform claims…" />}
      <fieldset disabled={busy}>
        {selected ? (
          <div className="staffColumns">
            <div>
              <section className="staffPanel">
                <small>Selected claim</small>
                <Recording row={selected} sample={sample} expanded />
              </section>
              <section className="staffPanel">
                <h2>Competing songs</h2>
                <p>
                  {others.length
                    ? "Same provider and recording, different song. Check each version independently."
                    : "No competing song among loaded claims."}
                </p>
                {others.map((c) => (
                  <div key={c.id} className="staffNote">
                    <Recording row={c} sample={sample} expanded />
                    <button className="dashButton" onClick={() => inspect(c)}>
                      Review this claim
                    </button>
                  </div>
                ))}
                {more && (
                  <button className="dashButton" onClick={loadMore}>
                    Load more claims
                  </button>
                )}
              </section>
            </div>
            <div>
              <section className="staffPanel">
                <h2>Platform link decision</h2>
                <p>
                  Check the artist, song version, permission and public
                  availability. Exclude private or unlisted uploads, Shorts and
                  unauthorized copies. Check shared label and Topic uploads
                  manually.
                </p>
                <p>
                  Confirmation records attribution only. It grants no chart
                  points. Earlier assignments may exist outside this queue.
                </p>
                <form className="caseBox" key={selected.id} onSubmit={decide}>
                  <label>
                    Decision
                    <select name="decision" required defaultValue="">
                      <option value="">Choose a decision</option>
                      {Object.entries(choices).map(([value, label]) => (
                        <option
                          key={value}
                          value={value}
                          disabled={
                            value === "confirmed" && !destination(selected)
                          }
                        >
                          {label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Feedback for the owner
                    <textarea name="reason" required maxLength={1000} />
                    <small>
                      Leave out private evidence and other claimants’ details.
                    </small>
                  </label>
                  <Reference />
                  <p>
                    Applies to claim {selected.id} · Version {selected.version}.
                    This decision resolves the current reports for this claim.
                  </p>
                  <button className="caseSubmit">Record decision</button>
                </form>
              </section>
            </div>
          </div>
        ) : (
          !error &&
          (!busy || rows.length > 0) && (
            <>
              <div className="staffStats">
                {[
                  ["Loaded claims", rows.length],
                  ["Competing claims", conflicts.length],
                  ["Reported links", reported.length],
                  [
                    "Disputed",
                    rows.filter((c) => c.state === "disputed").length,
                  ],
                ].map(([label, n]) => (
                  <div key={label}>
                    <small>{label}</small>
                    <strong>{n}</strong>
                  </div>
                ))}
              </div>
              <section className="staffPanel">
                <h2>Ownership queue</h2>
                <p>
                  Oldest declarations first. Comparisons include loaded claims
                  only.
                </p>
                <div className="staffFilters">
                  <label>
                    Show claims
                    <select
                      value={filter}
                      onChange={(e) => show(e.target.value)}
                    >
                      {[
                        "all",
                        "competing",
                        "reported",
                        "pending",
                        "disputed",
                        "confirmed",
                        "unavailable",
                      ].map((v) => (
                        <option key={v} value={v}>
                          {v[0].toUpperCase() + v.slice(1)}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
                {!visible.length && <p>No matching claims loaded.</p>}
                {visible.map((c) => (
                  <div key={c.id} className="staffNote">
                    <Recording row={c} sample={sample} />
                    {conflicts.includes(c) && (
                      <strong>Competing song claim</strong>
                    )}
                    <button className="dashButton" onClick={() => inspect(c)}>
                      Inspect claim
                    </button>
                  </div>
                ))}
                {more && (
                  <button className="dashButton" onClick={loadMore}>
                    Load more claims
                  </button>
                )}
              </section>
            </>
          )
        )}
      </fieldset>
    </article>
  );
}
