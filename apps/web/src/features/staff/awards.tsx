"use client";
import Link from "next/link";
import { useRef, useState, type FormEvent } from "react";
import { z } from "zod";
import { uuid } from "../../lib/charts";
import { request, AccountError } from "../../services/account";
import { award, medalFor } from "../../services/medals";
import { MedalArt } from "../medals/art";
import { awards } from "../details/fixtures";
import type { Medal } from "../medals/model";
import { StaffNav } from "./nav";
import { Session } from "./session";
import { Reference } from "./grants";
import { reference } from "./access";
import { example, draft, proposal, preview, previewKey } from "./publication";
import { command, correction, pending, type Action } from "./award-model";

function focusNotice(node: HTMLElement | null) {
  node?.focus();
}
const timeline = z.object({
  items: award.array().max(50),
  total: z.int().nonnegative(),
});
type Page = {
  items: Medal[];
  total: number;
  offset: number;
  kind: string;
  subject: string;
};
function samples(kind: string) {
  return [1, 2, 3].map((design) => ({
    id: String(100 + design),
    design,
    title: awards[design][0],
    tier: awards[design][1],
    description: "Sample " + kind + " placement #" + design,
    edition: "/editions/" + example,
  }));
}
const actions = {
  propose: "Propose revocation",
  approve: "Approve revocation",
  reconsider: "Request reconsideration",
};
export function Awards({ sample }: { sample: boolean }) {
  const awardField = useRef<HTMLInputElement>(null);
  const editionField = useRef<HTMLInputElement>(null);
  const [page, show] = useState<Page>(),
    [id, select] = useState(""),
    [mode, choose] = useState<Action>("propose"),
    [edition, setEdition] = useState(sample ? example : ""),
    [series, setSeries] = useState<ReturnType<typeof correction>>();
  const [message, say] = useState(""),
    [error, warn] = useState(""),
    [busy, wait] = useState(false),
    [login, auth] = useState(false);
  const [held, hold] = useState(["104"]),
    [released, release] = useState<string[]>([]),
    [pendingReview, setPreview] = useState<ReturnType<typeof command>>();
  function clear() {
    show(undefined);
    setSeries(undefined);
    select("");
    setEdition("");
    setPreview(undefined);
  }
  async function perform(fn: () => Promise<void>) {
    if (busy) return;
    wait(true);
    say("");
    warn("");
    auth(false);
    try {
      await fn();
    } catch (e) {
      if (e instanceof AccountError) {
        if ([401, 403].includes(e.status)) {
          clear();
          auth(true);
        }
        if (e.status === 409) {
          show(undefined);
          setSeries(undefined);
        }
        warn(
          e.status === 409
            ? "Record changed or ineligible. Check the current award, hold or edition before retrying."
            : e.status === 403
              ? "A fresh, independent reviewer with the required permission is needed."
              : e.status === 404
                ? "Record unavailable or feature disabled."
                : e.message,
        );
      } else
        warn(
          e instanceof z.ZodError
            ? "Check the IDs, audit reference and reason. The record could not be verified."
            : "Request unconfirmed. Verify the record before retrying.",
        );
    } finally {
      wait(false);
    }
  }
  async function lookup(kind: string, subject: string, offset: number) {
    show(undefined);
    select("");
    uuid.parse(subject);
    if (sample) {
      const items = samples(kind).filter(
        (m) => ![...held, ...released].includes(m.id),
      );
      show({ kind, subject, items, offset, total: items.length });
      return;
    }
    const data = timeline.parse(
      await request(kind + "s/" + subject + "/badges?offset=" + offset),
    );
    if (data.items.some((a) => a.subject !== kind || a.subject_id !== subject))
      throw Error();
    show({
      kind,
      subject,
      offset,
      total: data.total,
      items: data.items.map((a) => medalFor(a)),
    });
  }
  function submit(
    e: FormEvent<HTMLFormElement>,
    task: "lookup" | "review" | "edition" | "correct",
  ) {
    e.preventDefault();
    const form = e.currentTarget;
    const data = new FormData(form);
    const field = (name: string) => String(data.get(name) ?? "").trim();
    void perform(async () => {
      if (task === "lookup")
        return lookup(field("kind"), field("subject").toLowerCase(), 0);
      if (task === "edition") {
        setSeries(undefined);
        const key = uuid.parse(edition.trim()).toLowerCase();
        setSeries(
          correction(
            key,
            sample
              ? {
                  kind: "artist",
                  cadence: "weekly",
                  institution: null,
                  edition: {
                    id: key,
                    revision: example,
                    starts_at: "2026-12-06T23:00:00Z",
                  },
                }
              : await request("editions/" + key),
          ),
        );
        return;
      }
      if (task === "correct" && series) {
        const body = draft.parse({ ...series, reason: field("reason") });
        const ref = reference.parse(field("reference"));
        if (sample) {
          const p = preview(body, crypto.randomUUID());
          sessionStorage.setItem(previewKey, JSON.stringify(p));
          say(
            "Preview correction prepared. Load this fictional proposal in edition review · " +
              p.id,
          );
        } else {
          const p = proposal.parse(
            await request("staff/editions", "POST", body, undefined, ref),
          );
          say(
            "Correction proposed. Give proposal " +
              p.id +
              " privately to another publisher for edition review.",
          );
        }
        setSeries(undefined);
        return;
      }
      if (task !== "review") return;
      const cmd = command(
        mode,
        id.trim(),
        field("reason"),
        field("reference"),
        field("approval"),
      );
      let result;
      if (sample) {
        if (
          mode === "reconsider"
            ? !held.includes(id)
            : !["101", "102", "103"].includes(id) ||
              held.includes(id) ||
              released.includes(id)
        )
          throw new AccountError(409, "");
        if (mode === "propose") {
          setPreview(cmd);
          result = { approval_id: example };
        } else if (mode === "approve") {
          if (
            cmd.approval !== example ||
            cmd.path !== pendingReview?.path ||
            cmd.reference !== pendingReview.reference ||
            cmd.body.reason !== pendingReview.body.reason
          )
            throw new AccountError(409, "");
          hold([...held, id]);
          setPreview(undefined);
          result = null;
        } else {
          hold(held.filter((v) => v !== id));
          release([...released, id]);
          result = null;
        }
      } else
        result = await request(
          cmd.path,
          "POST",
          cmd.body,
          undefined,
          cmd.reference,
          cmd.approval,
        );
      if (result !== null) {
        if (mode === "reconsider") throw Error();
        say(
          "Pending approval · " +
            pending.parse(result).approval_id +
            ". No revocation yet. Share the ID, award number, exact reason and reference privately with another reviewer within 24 hours.",
        );
      } else {
        say(
          mode === "reconsider"
            ? "Manual hold released. The worker must recheck eligibility before restoration."
            : "Award " + id + " revoked. Other occurrences are unchanged.",
        );
        show(undefined);
        select("");
        form.reset();
      }
    });
  }
  return (
    <article className="personal staffCC adminCC">
      <small>
        {sample
          ? "Staff preview · Fictional awards"
          : "Awards workspace · Confidential"}
      </small>
      <h1>Medals and awards</h1>
      <StaffNav active="Medals and awards" />
      <div className="staffTools">
        {sample ? (
          <button
            className="dashButton"
            onClick={() => window.location.reload()}
          >
            Reset preview
          </button>
        ) : (
          <button
            disabled={busy}
            className="dashButton"
            onClick={() =>
              perform(async () => {
                clear();
                await request("staff/session", "DELETE");
                window.location.replace("/account");
              })
            }
          >
            End staff session
          </button>
        )}
      </div>
      {error && (
        <p role="alert" tabIndex={-1} ref={focusNotice}>
          {error}
        </p>
      )}
      {message && (
        <div
          className="staffPanel"
          role="status"
          tabIndex={-1}
          ref={focusNotice}
        >
          <p>{message}</p>
        </div>
      )}
      {login && <Session />}
      <fieldset disabled={busy}>
        <div className="staffColumns">
          <div>
            <section className="staffPanel">
              <h2>Active medals</h2>
              <p>
                Look up public occurrences or enter an award number directly for
                private review.
              </p>
              <form
                className="caseBox"
                onSubmit={(e) => submit(e, "lookup")}
                onChange={() => {
                  show(undefined);
                  select("");
                }}
              >
                <label>
                  Collection
                  <select name="kind">
                    <option value="artist">Artist</option>
                    <option value="song">Song</option>
                  </select>
                </label>
                <label>
                  Artist or song UUID
                  <input
                    name="subject"
                    required
                    defaultValue={sample ? example : ""}
                  />
                </label>
                <button className="caseSubmit">Find medals</button>
              </form>
              {page && (
                <>
                  <p>{page.total} active awards</p>
                  {page.items.map((m) => (
                    <div key={m.id} className="staffNote">
                      <div style={{ width: 64 }}>
                        <MedalArt design={m.design} />
                      </div>
                      <h3>{m.title}</h3>
                      <p>
                        Award {m.id} · {m.tier} {m.earned}
                      </p>
                      <p>{m.description}</p>
                      <button
                        className="dashButton"
                        onClick={() => {
                          select(m.id);
                          awardField.current?.focus();
                          choose("propose");
                          say("");
                          warn("");
                        }}
                      >
                        Review award {m.id}
                      </button>
                      {m.edition && (
                        <button
                          className="dashButton"
                          onClick={() => {
                            setEdition(m.edition!.split("/").pop()!);
                            editionField.current?.focus();
                            setSeries(undefined);
                          }}
                        >
                          Use edition for correction
                        </button>
                      )}
                    </div>
                  ))}
                  <div className="staffTools">
                    {[-50, 50].map(
                      (step) =>
                        page.offset + step >= 0 &&
                        page.offset + step < page.total && (
                          <button
                            key={step}
                            className="dashButton"
                            onClick={() =>
                              perform(() =>
                                lookup(
                                  page.kind,
                                  page.subject,
                                  page.offset + step,
                                ),
                              )
                            }
                          >
                            {step < 0 ? "Previous" : "Next"} page
                          </button>
                        ),
                    )}
                  </div>
                </>
              )}
            </section>
          </div>
          <div>
            <section className="staffPanel">
              <h2>Award review</h2>
              <p>
                Revocation affects a single occurrence. A different reviewer
                must repeat the exact request within 24 hours.
              </p>
              {sample && (
                <p>
                  Try awards 101–103 or reconsider hold 104. Preview simulates
                  both reviewers.
                </p>
              )}
              <form
                className="caseBox"
                onSubmit={(e) => submit(e, "review")}
                key={login ? "denied" : "review"}
              >
                <label>
                  Action
                  <select
                    value={mode}
                    onChange={(e) => choose(e.target.value as Action)}
                  >
                    {Object.entries(actions).map(([v, t]) => (
                      <option key={v} value={v}>
                        {t}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Award number
                  <input
                    inputMode="numeric"
                    pattern="[1-9][0-9]*"
                    required
                    value={id}
                    ref={awardField}
                    onChange={(e) => select(e.target.value)}
                  />
                </label>
                {mode === "approve" && (
                  <label>
                    Approval ID
                    <input name="approval" required />
                  </label>
                )}
                {mode === "reconsider" && (
                  <p>
                    Only another reviewer can release a nonlegacy manual hold.
                    Restoration depends on worker validation.
                  </p>
                )}
                <label>
                  Review reason
                  <textarea required name="reason" maxLength={500} />
                  <small>
                    Use a factual reason suitable for the recipient. Keep
                    private evidence out.
                  </small>
                </label>
                <Reference />
                <button className="caseSubmit">{actions[mode]}</button>
              </form>
            </section>
            <section className="staffPanel">
              <h2>Placement corrections</h2>
              <p>
                Correct the source edition. After independent publication the
                awards worker reconciles affected medals.
              </p>
              <form className="caseBox" onSubmit={(e) => submit(e, "edition")}>
                <label>
                  Edition ID
                  <input
                    required
                    value={edition}
                    ref={editionField}
                    onChange={(e) => {
                      setEdition(e.target.value);
                      setSeries(undefined);
                    }}
                  />
                </label>
                <button className="caseSubmit">Load edition</button>
              </form>
              {series && (
                <>
                  <p>
                    {series.cadence} {series.kind} · {series.start} ·{" "}
                    {series.institution ?? "Nationwide"}
                  </p>
                  <p>Latest revision · {series.previous}</p>
                  <form
                    className="caseBox"
                    onSubmit={(e) => submit(e, "correct")}
                  >
                    <label>
                      Public correction notice
                      <textarea required name="reason" maxLength={500} />
                      <small>Omit private evidence and personal details.</small>
                    </label>
                    <Reference />
                    <button className="caseSubmit">Prepare correction</button>
                  </form>
                </>
              )}
              <Link className="lineCC" href="/staff/charts/review">
                Edition review ›
              </Link>
              <Link className="lineCC" href="/staff/appeals">
                Appeals ›
              </Link>
            </section>
          </div>
        </div>
      </fieldset>
    </article>
  );
}
