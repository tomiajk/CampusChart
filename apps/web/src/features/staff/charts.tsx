"use client";
import { Loading } from "../../components/loading";
import Link from "next/link";
import { useState, type FormEvent } from "react";
import { z } from "zod";
import { AccountError, request } from "../../services/account";
import { uuid } from "../../lib/charts";
import { Session } from "./session";
import { StaffNav } from "./nav";
import { Reference } from "./grants";
import { reference } from "./access";
import {
  draft,
  effective,
  example,
  preview,
  previewKey as key,
  proposal,
  ready,
  receipt,
  type Proposal,
} from "./publication";

function lagos(value: string) {
  return new Date(value).toLocaleString("en-GB", {
    timeZone: "Africa/Lagos",
    dateStyle: "medium",
    timeStyle: "short",
  });
}

function Placements({ row: p }: { row: Proposal }) {
  return (
    <section className="staffPanel">
      <p>Private proposal · {p.id}</p>
      <h2>
        {p.cadence} {p.kind} chart
      </h2>
      <p>
        {lagos(p.starts_at)} to {lagos(p.ends_at)} (Lagos, end exclusive)
      </p>
      <p>Campus · {p.institution ?? "Nationwide"}</p>
      <p>Series · {p.series}</p>
      <p>Rules · {p.version}</p>
      <p>
        Prepared by {p.preparer} on {lagos(p.created_at)} (Lagos)
      </p>
      {p.previous && (
        <div className="staffNote">
          <p>Replaces revision · {p.previous}</p>
          <strong>Public correction notice</strong>
          <p>{p.reason}</p>
        </div>
      )}
      <p>Checksum · {p.checksum}</p>
      <h3>Proposed placements ({p.candidates.length})</h3>
      {p.candidates.map((c, i) => (
        <div key={c.id} className="staffNote">
          <strong>
            #{i + 1} ·{" "}
            {(c.units / 60).toLocaleString("en-GB", {
              maximumFractionDigits: 3,
            })}{" "}
            points
          </strong>
          <p>
            {p.kind} · {c.id}
          </p>
          <p>
            {c.units} units · Campuses · {c.institutions.join(", ") || "None"}
          </p>
        </div>
      ))}
    </section>
  );
}

export function StaffCharts({
  review,
  sample,
}: {
  review: boolean;
  sample: boolean;
}) {
  const title = review ? "Edition review" : "Chart management";
  const [row, setRow] = useState<Proposal>(),
    [published, setPublished] = useState<z.infer<typeof receipt>>(),
    [error, warn] = useState(""),
    [message, say] = useState(""),
    [busy, wait] = useState(false),
    [login, authenticate] = useState(false),
    [correction, correct] = useState(false),
    [campus, scope] = useState(false);
  function clear() {
    setRow(undefined);
    setPublished(undefined);
    say("");
    warn("");
    authenticate(false);
  }
  async function submit(
    e: FormEvent<HTMLFormElement>,
    action: "prepare" | "load" | "publish" | "activate",
  ) {
    e.preventDefault();
    if (busy) return;
    const data = new FormData(e.currentTarget);
    const field = (name: string) => String(data.get(name) ?? "").trim();
    clear();
    wait(true);
    try {
      const ref =
        action === "load" ? undefined : reference.parse(field("reference"));
      const post = (path: string, body: object) =>
        request("staff/" + path, "POST", body, undefined, ref);
      if (action === "activate") {
        const simulation = uuid.parse(field("simulation"));
        const result = sample
          ? { effective_from: new Date().toISOString() }
          : effective.parse(await post("chart-activations", { simulation }));
        say(
          "Rules effective for periods starting from " +
            lagos(result.effective_from) +
            " (Lagos).",
        );
      } else if (action === "prepare") {
        const d = draft.parse({
          ...Object.fromEntries(data),
          institution: campus ? field("institution") : undefined,
          previous: correction ? field("previous") : undefined,
          reason: correction ? field("reason") : undefined,
        });
        if (!ready(d)) {
          warn(
            "Wait for the period to close and the ingestion allowance to pass.",
          );
          return;
        }
        const p = sample
          ? preview(
              {
                ...d,
                institution: d.institution ? example : undefined,
                previous: d.previous ? example : undefined,
              },
              crypto.randomUUID(),
            )
          : proposal.parse(await post("editions", d));
        if (sample) sessionStorage.setItem(key, JSON.stringify(p));
        setRow(p);
        say(
          "Proposal prepared. Give the proposal ID privately to another publisher.",
        );
      } else if (action === "load") {
        const id = uuid.parse(field("proposal")).toLowerCase();
        const p = proposal.parse(
          sample
            ? id === example
              ? preview()
              : JSON.parse(sessionStorage.getItem(key) ?? "null")
            : await request("staff/editions/" + id),
        );
        if (p.id !== id) throw new Error();
        setRow(p);
      } else if (row && row.candidates.length) {
        const result = receipt.parse(
          sample
            ? { id: example, revision: row.id, number: row.previous ? 2 : 1 }
            : await post("editions/" + row.id + "/publish", {
                checksum: row.checksum,
              }),
        );
        if (result.revision !== row.id) throw new Error();
        setPublished(result);
      }
    } catch (err) {
      const status = err instanceof AccountError ? err.status : 0;
      authenticate(status === 401 || status === 403);
      warn(
        status === 409
          ? "Publication held. Check the latest revision, evidence and rule activation before preparing or reviewing again."
          : status === 401 || status === 403
            ? "A fresh publisher session and independent approval are required."
            : status === 404
              ? "Record unavailable or chart publication disabled."
              : action === "publish"
                ? "Publication unconfirmed. Check the official edition before retrying."
                : action === "load"
                  ? "Could not verify this proposal. Check its ID and try again."
                  : err instanceof z.ZodError
                    ? "Check the IDs, audit reference, period alignment and correction fields."
                    : "Request unconfirmed. Check the record before retrying.",
      );
    } finally {
      wait(false);
    }
  }
  async function logout() {
    clear();
    wait(true);
    try {
      await request("staff/session", "DELETE");
      window.location.replace("/account");
    } catch {
      warn("Staff sign-out could not be confirmed. Try again.");
      wait(false);
    }
  }
  return (
    <article className="personal staffCC adminCC operationsCC">
      <small>
        {sample
          ? "Staff preview · Fictional charts"
          : "Publisher workspace · Confidential"}
      </small>
      <h1>{title}</h1>
      <StaffNav active={title} />
      <div className="staffTools">
        {sample ? (
          <button
            className="dashButton"
            disabled={busy}
            onClick={() => {
              sessionStorage.removeItem(key);
              clear();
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
      {error && <p role="alert">{error}</p>}
      {message && <p role="status">{message}</p>}
      {login && (
        <>
          <Link href="/sign-in" className="lineCC">
            Account sign-in ›
          </Link>
          <Session />
        </>
      )}
      <fieldset disabled={busy}>
        {published && (
          <section className="staffPanel" role="status">
            <h2>{sample ? "Preview published" : "Edition published"}</h2>
            <p>Edition · {published.id}</p>
            <p>
              Revision {published.number} · {published.revision}
            </p>
            {!sample && (
              <Link className="lineCC" href={"/editions/" + published.id}>
                View official edition ›
              </Link>
            )}
          </section>
        )}
        {review ? (
          <section className="staffPanel">
            <h2>Review a proposal</h2>
            <p>
              Enter the ID supplied by the preparer. Only a different publisher
              can approve it.
            </p>
            <form className="caseBox" onSubmit={(e) => submit(e, "load")}>
              <label>
                Proposal ID
                <input
                  required
                  name="proposal"
                  defaultValue={sample ? example : ""}
                  onChange={clear}
                />
              </label>
              <button className="caseSubmit">Load proposal</button>
            </form>
          </section>
        ) : (
          <div className="staffColumns">
            <section className="staffPanel">
              <h2>Prepare an edition</h2>
              {sample && (
                <p>
                  Preview uses fictional IDs and correction text. Only the
                  latest draft is kept in this tab.
                </p>
              )}
              <p>
                Use a closed Lagos period. Allow 30 minutes after a week, 2
                hours after a month or 6 hours after a year.
              </p>
              <form className="caseBox" onSubmit={(e) => submit(e, "prepare")}>
                <label>
                  Chart
                  <select name="kind">
                    <option value="artist">Artists</option>
                    <option value="song">Songs</option>
                  </select>
                </label>
                <label>
                  Frequency
                  <select name="cadence">
                    <option value="weekly">Weekly</option>
                    <option value="monthly">Monthly</option>
                    <option value="yearly">Yearly</option>
                  </select>
                </label>
                <label>
                  Period start
                  <input
                    required
                    type="date"
                    name="start"
                    defaultValue={sample ? "2026-12-07" : ""}
                  />
                  <small>Monday, first of the month or 1 January.</small>
                </label>
                <label>
                  Scope
                  <select onChange={(e) => scope(e.target.value === "campus")}>
                    <option value="national">Nationwide</option>
                    <option value="campus">Campus</option>
                  </select>
                </label>
                {campus && (
                  <label>
                    Institution ID
                    <input required name="institution" />
                  </label>
                )}
                <label>
                  Edition type
                  <select
                    onChange={(e) => correct(e.target.value === "correction")}
                  >
                    <option value="new">First publication</option>
                    <option value="correction">Correction</option>
                  </select>
                </label>
                {correction && (
                  <>
                    <label>
                      Latest revision ID
                      <input required name="previous" />
                    </label>
                    <label>
                      Public correction notice
                      <textarea required maxLength={500} name="reason" />
                      <small>
                        Exclude private evidence and personal details.
                      </small>
                    </label>
                  </>
                )}
                <Reference />
                <button className="caseSubmit">Prepare proposal</button>
              </form>
            </section>
            <div>
              <section className="staffPanel">
                <h2>Independent review</h2>
                <Link href="/staff/ranking" className="lineCC">
                  Run simulations and inspect results ›
                </Link>
                <Link href="/staff/ranking/integrity" className="lineCC">
                  Review ranking integrity ›
                </Link>
                <p>
                  Check the proposed order and public notice before approval.
                  Staff cannot edit scores.
                </p>
                <Link href="/staff/charts/review" className="lineCC">
                  Review and publish ›
                </Link>
              </section>
              <section className="staffPanel">
                <details>
                  <summary>Activate chart rules</summary>
                  <p>
                    Approve another staff member’s completed simulation for
                    future periods only.
                  </p>
                  <form
                    className="caseBox"
                    onSubmit={(e) => submit(e, "activate")}
                  >
                    <label>
                      Simulation ID
                      <input required name="simulation" />
                    </label>
                    <Reference />
                    <button className="caseSubmit">Activate rules</button>
                  </form>
                </details>
              </section>
            </div>
          </div>
        )}
        {busy && <Loading label="Checking chart records…" />}
        {row && <Placements row={row} />}
        {review && row && row.candidates.length > 0 && (
          <section className="staffPanel">
            <h2>Publication</h2>
            <form className="caseBox" onSubmit={(e) => submit(e, "publish")}>
              <label>
                Confirm approval
                <select required defaultValue="">
                  <option value="">Select a decision</option>
                  <option value="approve">
                    I independently reviewed this exact proposal
                  </option>
                </select>
              </label>
              <Reference />
              <button className="caseSubmit">
                {sample ? "Publish preview" : "Publish edition"}
              </button>
            </form>
          </section>
        )}
      </fieldset>
    </article>
  );
}
