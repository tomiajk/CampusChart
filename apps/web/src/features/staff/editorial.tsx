"use client";
import Link from "next/link";
import { useState, useRef, useEffect, type FormEvent } from "react";
import { AccountError, request } from "../../services/account";
import { uuid } from "../../lib/charts";
import { Row } from "../discovery/row";
import { types, type Item } from "../discovery/catalogue";
import { StaffNav } from "./nav";
import { Session } from "./session";
import { Reference } from "./grants";
import { reference } from "./access";
import {
  fake,
  kind,
  lagos,
  localTime,
  matches,
  preview,
  proposal,
  receipt,
  sampleId,
  sampleItems,
  status,
  type Pick,
  type Kind,
} from "./picks";

const path = "staff/discovery-picks";
function focus(node: HTMLElement | null) {
  node?.focus();
}
function Card({ item }: { item: Item }) {
  return (
    <section className="staffPanel">
      <small>Explore placement preview</small>
      <h2>Editors’ picks</h2>
      <Row newTab item={item} from="/staff/editorial" />
    </section>
  );
}
function Review({
  pick,
  item,
  approve,
  own,
  sample,
}: {
  pick: Pick;
  item: Item;
  approve: (ref: string) => void;
  own: boolean;
  sample: boolean;
}) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const state = status(pick, now);
  return (
    <>
      <Card item={item} />
      <section className="staffPanel">
        <span className="grantCC">{state}</span>
        <h2>Placement details</h2>
        <p>Pick · {pick.id}</p>
        <p>
          Target · {pick.kind} · {pick.target}
        </p>
        <p>Starts · {lagos(pick.starts_at)} (Lagos)</p>
        <p>Ends · {lagos(pick.ends_at)} (Lagos)</p>
        <h3>Editorial reason</h3>
        <p>{pick.reason}</p>
        <p>Proposed by · {pick.author}</p>
        {pick.approved_at && (
          <>
            <p>Approved by · {pick.reviewer}</p>
            <p>Approved · {lagos(pick.approved_at)} (Lagos)</p>
          </>
        )}
        {state === "Awaiting approval" &&
          (own ? (
            <p>
              Another editor must approve this proposal. Share the pick ID
              privately.
            </p>
          ) : (
            <form
              className="caseBox"
              onSubmit={(e) => {
                e.preventDefault();
                approve(String(new FormData(e.currentTarget).get("reference")));
              }}
            >
              <h3>Independent approval</h3>
              <p>
                Check the target, reason and placement window. A visible target
                can appear in Explore during the approved window.
              </p>
              <label className="caseCheck">
                <input type="checkbox" required />I reviewed this placement
                independently.
              </label>
              <Reference />
              <button className="caseSubmit">
                {sample ? "Approve preview" : "Approve placement"}
              </button>
            </form>
          ))}
      </section>
    </>
  );
}

export function Editorial({ sample }: { sample: boolean }) {
  const [screen, setScreen] = useState<"create" | "review">("create");
  const [type, choose] = useState<Kind>("artist"),
    [query, search] = useState(""),
    [rows, list] = useState<Item[]>(),
    [cursor, next] = useState(""),
    [target, select] = useState<Item>();
  const [id, identify] = useState(""),
    [pick, show] = useState<Pick>(),
    [busy, wait] = useState(false),
    [error, warn] = useState(""),
    [notice, say] = useState(""),
    [login, auth] = useState(false);
  const demo = useRef(new Map<string, { pick: Pick; item: Item }>());
  const own = useRef(new Set<string>());
  function reset() {
    list(undefined);
    next("");
    select(undefined);
    show(undefined);
    warn("");
    say("");
    auth(false);
  }
  function change(view: typeof screen) {
    reset();
    setScreen(view);
  }
  async function perform(work: () => Promise<void>, invalid: string) {
    if (busy) return;
    wait(true);
    warn("");
    say("");
    auth(false);
    try {
      await work();
    } catch (e) {
      if (e instanceof AccountError) {
        reset();
        auth(e.status === 401 || e.status === 403);
        warn(
          e.status === 409
            ? "Approval unavailable. The pick may be expired, hidden, already approved or your own. Reload the preview."
            : e.status === 401 || e.status === 403
              ? "Fresh editor access is required."
              : e.status === 404
                ? "Target or pick unavailable. Check visibility and enabled features."
                : e.message,
        );
      } else warn(invalid);
    } finally {
      wait(false);
    }
  }
  function find(after = "") {
    void perform(async () => {
      const q = query.trim();
      const params = new URLSearchParams({ type, q });
      if (after) params.set("cursor", after);
      const result = sample
        ? { rows: sampleItems(type, q), next: "" }
        : matches(await request("search?" + params), type);
      list(result.rows);
      next(result.next);
    }, "Could not load discovery results.");
  }
  function propose(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!target) return;
    const data = new FormData(e.currentTarget);
    const field = (name: string) => String(data.get(name) ?? "").trim();
    void perform(async () => {
      const input = proposal(
        sample ? { ...target, id: sampleId(target) } : target,
        field("reason"),
        field("start"),
        field("end"),
      );
      const ref = reference.parse(field("reference"));
      const result = sample
        ? { id: crypto.randomUUID() }
        : receipt.parse(await request(path, "POST", input, undefined, ref));
      if (sample)
        demo.current.set(result.id, {
          item: target,
          pick: {
            id: result.id,
            target: input.id,
            kind: input.kind,
            name: target.name,
            author: fake(1),
            reason: input.reason,
            starts_at: input.start,
            ends_at: input.end,
            reviewer: null,
            approved_at: null,
          },
        });
      own.current.add(result.id);
      change("review");
      identify(result.id);
      say(
        "Proposal created. Give this pick ID privately to another editor · " +
          result.id,
      );
    }, "Check the reason, audit reference and Lagos times. The placement must end in the future and last at most seven days.");
  }
  function load() {
    show(undefined);
    void perform(async () => {
      const key = uuid.parse(id.trim()).toLowerCase();
      const result = preview.parse(
        sample ? demo.current.get(key)?.pick : await request(path + "/" + key),
      );
      if (result.id !== key) throw Error();
      show(result);
    }, "Could not verify the pick. Check its ID and reload.");
  }
  function approve(ref: string) {
    if (!pick) return;
    show(undefined);
    void perform(async () => {
      const audit = reference.parse(ref);
      if (
        status(pick) !== "Awaiting approval" ||
        (!sample && own.current.has(pick.id))
      )
        throw Error();
      if (sample) {
        const updated = {
          ...pick,
          reviewer: fake(2),
          approved_at: new Date().toISOString(),
        };
        demo.current.get(pick.id)!.pick = updated;
        show(updated);
      } else if (
        (await request(
          path + "/" + pick.id + "/approve",
          "POST",
          undefined,
          undefined,
          audit,
        )) !== null
      )
        throw Error();
      say(
        sample
          ? "Preview approved. Public Explore is unchanged."
          : "Placement approved. Reload the preview to check the current status.",
      );
    }, "Approval unconfirmed. Reload the preview before retrying.");
  }
  return (
    <article className="personal staffCC adminCC">
      <small>
        {sample
          ? "Staff preview · Fictional placements"
          : "Editorial workspace · Confidential"}
      </small>
      <h1>Editorial</h1>
      <StaffNav active="Editorial" />
      <div className="staffTools">
        <Link href="/explore" target="_blank" rel="noreferrer">
          Explore ↗
        </Link>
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
              perform(async () => {
                reset();
                identify("");
                await request("staff/session", "DELETE");
                window.location.replace("/account");
              }, "Sign-out unconfirmed.")
            }
          >
            End staff session
          </button>
        )}
      </div>
      {error && (
        <p role="alert" ref={focus} tabIndex={-1}>
          {error}
        </p>
      )}
      {notice && (
        <section role="status" className="staffPanel" tabIndex={-1} ref={focus}>
          <p>{notice}</p>
        </section>
      )}
      {login && <Session />}
      <fieldset disabled={busy}>
        <div className="staffTools">
          <button
            className="dashButton"
            aria-pressed={screen === "create"}
            onClick={() => change("create")}
          >
            New pick
          </button>
          <button
            className="dashButton"
            aria-pressed={screen === "review"}
            onClick={() => change("review")}
          >
            Review placement
          </button>
        </div>
        {screen === "create" ? (
          <div className="staffColumns">
            <div>
              <section className="staffPanel">
                <h2>Discovery picks</h2>
                <p>
                  Choose an artist, song or campus for Explore. Editorial
                  placement adds no chart points.
                </p>
                <form
                  className="caseBox"
                  onSubmit={(e) => {
                    e.preventDefault();
                    find();
                  }}
                >
                  <label>
                    Placement type
                    <select
                      value={type}
                      onChange={(e) => {
                        choose(kind.parse(e.target.value));
                        reset();
                        search("");
                      }}
                    >
                      {kind.options.map((k) => (
                        <option key={k} value={k}>
                          {types[k]}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Search by name
                    <input
                      maxLength={100}
                      value={query}
                      onChange={(e) => {
                        reset();
                        search(e.target.value);
                      }}
                    />
                  </label>
                  <button className="caseSubmit">Find targets</button>
                </form>
                {rows?.length === 0 && <p>No matching targets.</p>}
                {rows?.map((item) => (
                  <div className="staffNote" key={item.id}>
                    <strong>{item.name}</strong>
                    <p>{item.subtitle}</p>
                    {!sample && <p>{item.id}</p>}
                    <button
                      className="dashButton"
                      onClick={() => {
                        select(item);
                        say("");
                        warn("");
                      }}
                    >
                      Choose {item.name}
                    </button>
                  </div>
                ))}
                {cursor && (
                  <button className="dashButton" onClick={() => find(cursor)}>
                    Next page
                  </button>
                )}
              </section>
            </div>
            <div>
              {target ? (
                <>
                  <Card item={target} />
                  <section className="staffPanel">
                    <h2>Placement window</h2>
                    <p>
                      Use Lagos time. The end is exclusive and must fall within
                      seven days of the start.
                    </p>
                    <form
                      className="caseBox"
                      key={target.id}
                      onSubmit={propose}
                    >
                      <label>
                        Starts
                        <input
                          type="datetime-local"
                          name="start"
                          defaultValue={localTime(Date.now())}
                          required
                        />
                      </label>
                      <label>
                        Ends
                        <input
                          type="datetime-local"
                          name="end"
                          defaultValue={localTime(Date.now() + 86400000)}
                          required
                        />
                      </label>
                      <label>
                        Editorial reason
                        <textarea name="reason" required maxLength={500} />
                        <small>
                          Explain why this pick belongs in Explore. Only staff
                          see this reason.
                        </small>
                      </label>
                      <Reference />
                      <button className="caseSubmit">Propose pick</button>
                    </form>
                  </section>
                </>
              ) : (
                <section className="staffPanel">
                  <h2>Placement preview</h2>
                  <p>
                    Choose a result to see its Explore card and set the display
                    window. A second editor approves the proposal.
                  </p>
                </section>
              )}
            </div>
          </div>
        ) : (
          <div className="staffColumns">
            <div>
              <section className="staffPanel">
                <h2>Review placement</h2>
                <p>
                  {sample
                    ? "Create a fictional pick first. This page simulates a second editor for approval."
                    : "Enter the pick ID supplied by the proposing editor."}
                </p>
                <form
                  className="caseBox"
                  onSubmit={(e) => {
                    e.preventDefault();
                    load();
                  }}
                >
                  <label>
                    Pick ID
                    <input
                      required
                      value={id}
                      onChange={(e) => {
                        identify(e.target.value);
                        show(undefined);
                        say("");
                        warn("");
                      }}
                    />
                  </label>
                  <button className="caseSubmit">Load preview</button>
                </form>
              </section>
            </div>
            <div>
              {pick && (
                <Review
                  key={pick.id}
                  pick={pick}
                  sample={sample}
                  approve={approve}
                  own={!sample && own.current.has(pick.id)}
                  item={
                    demo.current.get(pick.id)?.item ?? {
                      kind: pick.kind,
                      id: pick.target,
                      name: pick.name,
                    }
                  }
                />
              )}
            </div>
          </div>
        )}
      </fieldset>
    </article>
  );
}
