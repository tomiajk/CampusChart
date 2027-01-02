"use client";
import { Loading } from "../../components/loading";
import Link from "next/link";
import { useRef, useState, type FormEvent } from "react";
import { AccountError, request } from "../../services/account";
import { uuid } from "../../lib/charts";
import { StaffNav } from "./nav";
import { Session } from "./session";
import { Reference } from "./grants";
import { reference } from "./access";
import { words, when } from "./model";
import { example } from "./publication";
import {
  choices,
  decision,
  demo,
  history,
  receipt,
  run,
  saved,
  target,
  windowFor,
  type Run,
  type Review,
  type Filter,
} from "./ranking-model";

function Results({ data: r }: { data: Run }) {
  return (
    <section className="staffPanel">
      <small>Private simulation · {r.version}</small>
      <h2>{words(r.state)}</h2>
      <p>Run · {r.id}</p>
      <p>
        {words(r.period.cadence)} · {when(r.period.start)} to{" "}
        {when(r.period.end)}
      </p>
      <p>Exclusive cutoff · {r.period.cutoff}</p>
      <p>Input hash · {r.input_hash}</p>
      <p>Watermark · {r.watermark}</p>
      {r.state === "completed" ? (
        <>
          <p>Checksum · {r.checksum}</p>
          <h3>
            {r.kind} results · {r.total}
          </h3>
          <p>{r.institution || "Nationwide"}</p>
          {r.informational && (
            <p>Informational only · Too few eligible entries for positions.</p>
          )}
          {Object.entries(r.exclusions).map(([key, n]) => (
            <p key={key}>
              {words(key)} · {n} excluded
            </p>
          ))}
          {!r.items.length && <p>No matching entries.</p>}
          {r.items.map((item) => (
            <details className="staffNote" key={item.id}>
              <summary>
                {item.candidate_position
                  ? "#" + item.candidate_position
                  : "Unranked"}{" "}
                ·{" "}
                {item.points.toLocaleString("en-GB", {
                  maximumFractionDigits: 3,
                })}{" "}
                points
              </summary>
              <p>{item.id}</p>
              {item.exclusion && <p>{words(item.exclusion)}</p>}
              <p>Institutions · {item.institutions?.join(", ") || "None"}</p>
              <p>
                {item.units} units · {item.direct_units} direct ·{" "}
                {item.music_units} music
              </p>
              <p>
                {item.supporters} supporters · {item.song_supporters} song
                supporters
              </p>
              <p>
                {item.follows} follows · {item.likes} likes · {item.saves} saves
              </p>
              <p>Tie key · {item.tie}</p>
              {item.allocations?.map((a, i) => (
                <p key={i}>
                  {a.artist || "Text credit"} · {a.units} units before cap ·{" "}
                  {a.included ? "Included" : "Excluded"}
                </p>
              ))}
            </details>
          ))}
        </>
      ) : (
        <p>
          {r.state === "queued"
            ? "Load results again after worker processing."
            : "Check coverage and integrity holds before requesting another run."}
        </p>
      )}
    </section>
  );
}

export function Ranking({
  sample,
  integrity,
}: {
  sample: boolean;
  integrity: boolean;
}) {
  const title = integrity ? "Ranking integrity" : "Ranking simulations";
  const [busy, wait] = useState(false),
    [error, warn] = useState(""),
    [message, say] = useState(""),
    [login, auth] = useState(false);
  const [review, setReview] = useState<Review>(),
    [result, setResult] = useState<{ data: Run; filter: Filter }>(),
    [id, setId] = useState(sample ? example : "");
  const retry = useRef({ key: "", id: "" }),
    sampleRun = useRef<{
      id: string;
      window: ReturnType<typeof windowFor>;
    } | null>(null);
  const reviews = useRef(new Map<string, Review["rows"]>());
  function clear() {
    setReview(undefined);
    setResult(undefined);
    warn("");
    say("");
    auth(false);
  }
  async function execute(work: () => Promise<void>, invalid: string) {
    if (busy) return;
    clear();
    wait(true);
    try {
      await work();
    } catch (e) {
      if (e instanceof AccountError) {
        auth([401, 403].includes(e.status));
        warn(
          e.status === 409
            ? integrity
              ? "Decision changed. Reload history before reviewing again."
              : "Check the period, coverage and request ID."
            : e.status === 403
              ? "Independent integrity access required."
              : e.status === 404
                ? "Record unavailable or ranking disabled."
                : e.message,
        );
      } else warn(invalid);
    } finally {
      wait(false);
    }
  }
  async function load(f: Filter) {
    const { id, kind, institution, offset, excluded } = f;
    if (sample && id !== example && id !== sampleRun.current?.id) throw Error();
    const query = new URLSearchParams({
      kind,
      offset: String(offset),
      excluded: String(excluded),
    });
    if (institution) query.set("institution", institution);
    const data = sample
      ? demo(f, id === example ? undefined : sampleRun.current?.window)
      : run.parse(await request("staff/ranking-runs/" + id + "?" + query));
    if (
      data.id !== id ||
      (data.state === "completed" &&
        (data.kind !== kind || data.institution !== institution))
    )
      throw Error();
    setResult({ data, filter: f });
  }
  function submit(
    e: FormEvent<HTMLFormElement>,
    action: "queue" | "read" | "lookup" | "save",
  ) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const field = (name: string) => String(form.get(name) ?? "").trim();
    void execute(
      async () => {
        if (action === "queue") {
          const window = windowFor(
            field("start"),
            field("cadence"),
            field("cutoff"),
          );
          const ref = reference.parse(field("reference"));
          const key = JSON.stringify(window);
          if (retry.current.key !== key)
            retry.current = { key, id: crypto.randomUUID() };
          const response = sample
            ? { id: crypto.randomUUID(), state: "completed" }
            : receipt.parse(
                await request(
                  "staff/ranking-runs",
                  "POST",
                  { ...window, request_id: retry.current.id },
                  undefined,
                  ref,
                ),
              );
          if (sample) sampleRun.current = { id: response.id, window };
          retry.current.key = "";
          setId(response.id);
          say(
            words(response.state) +
              " · Run ID entered below. Load results to check status.",
          );
        } else if (action === "read") {
          await load({
            id: uuid.parse(id.trim()).toLowerCase(),
            kind: field("kind"),
            institution: field("institution")
              ? uuid.parse(field("institution")).toLowerCase()
              : "",
            excluded: field("selection") === "excluded",
            offset: 0,
          });
        } else if (action === "lookup") {
          const t = target.parse({
            kind: field("kind"),
            subject: field("subject"),
          });
          const rows = sample
            ? (reviews.current.get(t.kind + t.subject) ?? [])
            : history.parse(
                await request(
                  "staff/ranking-decisions?" + new URLSearchParams(t),
                ),
              );
          if (
            rows.some(
              (r, i) =>
                r.kind !== t.kind ||
                r.subject !== t.subject ||
                (i > 0 && r.id >= rows[i - 1].id),
            )
          )
            throw Error();
          setReview({ ...t, rows });
        } else if (review) {
          const body = decision(review, field("state"), field("evidence"));
          const ref = reference.parse(field("reference"));
          const { id } = sample
            ? { id: body.previous + 1 }
            : saved.parse(
                await request(
                  "staff/ranking-decisions",
                  "POST",
                  body,
                  undefined,
                  ref,
                ),
              );
          if (sample)
            reviews.current.set(body.kind + body.subject, [
              {
                ...body,
                id,
                evidence: "Fictional evidence",
                reviewer: example,
                recorded_at: new Date().toISOString(),
              },
              ...review.rows,
            ]);
          say(
            "Decision " +
              id +
              " recorded. Start a new simulation to capture changes.",
          );
        }
      },
      action === "queue"
        ? "Check the Lagos start and cutoff. Use a covered period from 2026 and a past cutoff."
        : action === "save"
          ? "Check the evidence and reload history before retrying."
          : "Check the ID and reload. The record could not be verified.",
    );
  }
  const page = (offset: number) =>
    result &&
    execute(
      () => load({ ...result.filter, offset }),
      "Reload results to continue.",
    );
  return (
    <article className="personal staffCC adminCC operationsCC">
      <small>
        {sample
          ? "Staff preview · Fictional ranking"
          : "Integrity workspace · Confidential"}
      </small>
      <h1>{title}</h1>
      <StaffNav active={title} />
      <div className="staffTools">
        <Link href="/staff/charts">Chart management ›</Link>
        {sample ? (
          <button
            className="dashButton"
            onClick={() => window.location.reload()}
          >
            Reset preview
          </button>
        ) : (
          <button
            className="dashButton"
            disabled={busy}
            onClick={() =>
              execute(async () => {
                await request("staff/session", "DELETE");
                window.location.replace("/account");
              }, "Sign-out unconfirmed.")
            }
          >
            End staff session
          </button>
        )}
      </div>
      {error && <p role="alert">{error}</p>}
      {login && <Session />}
      {message && <p role="status">{message}</p>}
      {busy && <Loading label="Checking ranking records…" />}
      <fieldset disabled={busy}>
        {integrity ? (
          <div className="staffColumns">
            <div>
              <section className="staffPanel">
                <h2>Decision history</h2>
                <p>
                  Look up an active event or published song. Review only
                  subjects independent of your account.
                </p>
                <form
                  className="caseBox"
                  onChange={clear}
                  onSubmit={(e) => submit(e, "lookup")}
                >
                  <label>
                    Subject type
                    <select name="kind">
                      <option value="event">Event</option>
                      <option value="song">Song</option>
                    </select>
                  </label>
                  <label>
                    Event number or song UUID
                    <input
                      name="subject"
                      required
                      defaultValue={sample ? "123" : ""}
                    />
                  </label>
                  <button className="caseSubmit">Load history</button>
                </form>
                {review && (
                  <>
                    <p>
                      {review.kind} · {review.subject}
                    </p>
                    {!review.rows.length && <p>No previous decisions.</p>}
                    {review.rows.map((r) => (
                      <div key={r.id} className="staffNote">
                        <strong>
                          #{r.id} · {words(r.state)}
                        </strong>
                        <p>
                          {when(r.recorded_at)} · {r.reviewer}
                        </p>
                        <p>{r.evidence}</p>
                      </div>
                    ))}
                  </>
                )}
              </section>
            </div>
            {review && (
              <section className="staffPanel">
                <h2>Record decision</h2>
                <p>
                  Append a review to the history. Existing simulations stay
                  unchanged.
                </p>
                <form className="caseBox" onSubmit={(e) => submit(e, "save")}>
                  <label>
                    Decision
                    <select name="state" required defaultValue="">
                      <option value="">Choose a decision</option>
                      {choices(review.rows[0]?.state).map((s) => (
                        <option value={s} key={s}>
                          {words(s)}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Private evidence
                    <textarea name="evidence" required maxLength={1000} />
                  </label>
                  <Reference />
                  <button className="caseSubmit">Record decision</button>
                </form>
              </section>
            )}
          </div>
        ) : (
          <>
            <div className="staffColumns">
              <section className="staffPanel">
                <h2>New simulation</h2>
                <p>
                  Freeze first-party activity for a private run. No official
                  placements or awards are issued.
                </p>
                <form className="caseBox" onSubmit={(e) => submit(e, "queue")}>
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
                      type="date"
                      min="2026-01-01"
                      name="start"
                      required
                      defaultValue={sample ? "2026-12-07" : ""}
                    />
                    <small>Monday, first of month or 1 January in Lagos.</small>
                  </label>
                  <label>
                    Exclusive cutoff (Lagos)
                    <input type="datetime-local" name="cutoff" />
                    <small>Leave blank for a finished period.</small>
                  </label>
                  <Reference />
                  <button className="caseSubmit">Queue simulation</button>
                </form>
              </section>
              <section className="staffPanel">
                <h2>Simulation results</h2>
                <p>
                  Use the run ID to check progress or inspect a completed
                  simulation.
                </p>
                <form
                  className="caseBox"
                  onChange={() => setResult(undefined)}
                  onSubmit={(e) => submit(e, "read")}
                >
                  <label>
                    Run ID
                    <input
                      required
                      value={id}
                      onChange={(e) => setId(e.target.value)}
                    />
                  </label>
                  <label>
                    Chart
                    <select name="kind">
                      <option value="artist">Artists</option>
                      <option value="song">Songs</option>
                    </select>
                  </label>
                  <label>
                    Institution UUID
                    <input name="institution" placeholder="Nationwide" />
                  </label>
                  <label>
                    Entries
                    <select name="selection">
                      <option value="eligible">Eligible</option>
                      <option value="excluded">Excluded</option>
                    </select>
                  </label>
                  <button className="caseSubmit">Load results</button>
                </form>
              </section>
            </div>
            {result && (
              <>
                <Results data={result.data} />
                <div className="staffTools">
                  {result.filter.offset > 0 && (
                    <button
                      className="dashButton"
                      onClick={() => page(result.filter.offset - 50)}
                    >
                      Previous page
                    </button>
                  )}
                  {result.data.state === "completed" &&
                    result.filter.offset + 50 < result.data.total && (
                      <button
                        className="dashButton"
                        onClick={() => page(result.filter.offset + 50)}
                      >
                        Next page
                      </button>
                    )}
                </div>
              </>
            )}
          </>
        )}
      </fieldset>
    </article>
  );
}
