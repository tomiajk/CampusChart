"use client";
import { Loading } from "../../components/loading";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { z } from "zod";
import { request, AccountError } from "../../services/account";
import { getDemo } from "../account/demo";
import { Bar } from "../account/dashboard";
import {
  reportStatus,
  appealStatus,
  historySchema,
  statement,
  receipt,
  issues,
  type Issue,
  type SampleReceipt,
} from "./model";
import { record, history } from "./sample";
import { Statement, failure } from "./fields";

const root = "/account/cases";
type Info = { id: string; version: number; due: string };
function date(raw: string) {
  return new Date(raw).toLocaleString();
}
function responseError(e: unknown) {
  return e instanceof AccountError && e.status === 401
    ? "Sign in to access this private case."
    : failure(e);
}
function CaseForm({
  info,
  decision,
  music,
  sample = false,
}: {
  info?: Info;
  decision?: string;
  music?: string;
  sample?: boolean;
}) {
  const router = useRouter();
  const [busy, wait] = useState(false);
  const [error, warn] = useState("");
  const [sent, done] = useState(false);
  async function submit(data: FormData) {
    if (busy) return;
    wait(true);
    warn("");
    try {
      const body = statement(data);
      if (info) {
        await request("me/moderation/" + info.id + "/responses", "POST", {
          ...body,
          version: info.version,
        });
        done(true);
      } else {
        const result =
          sample && music
            ? record("appeal", music, "music")
            : receipt.parse(
                await request("appeals", "POST", {
                  ...body,
                  source: music ? "music" : "moderation",
                  decision_id: music ?? decision,
                }),
              );
        router.push(root + "?appeal=" + result.id);
      }
    } catch (e) {
      warn(responseError(e));
      wait(false);
    }
  }
  if (sent) return <p role="status">Private reply sent.</p>;
  if (info && Date.parse(info.due) <= Date.now())
    return <p>Response window closed.</p>;
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        submit(new FormData(e.currentTarget));
      }}
    >
      {info && (
        <p>Reply by {date(info.due)}. You can reply once per request.</p>
      )}
      <Statement
        label={
          info
            ? "Additional information"
            : "Why should this decision be reviewed?"
        }
        sample={sample}
      />
      {error && <p role="alert">{error}</p>}
      <button className="caseSubmit" disabled={busy}>
        {info ? "Send private reply" : "Submit appeal"}
      </button>
    </form>
  );
}

export function Cases({
  sample,
  mode,
  id,
}: {
  sample: boolean;
  mode?: "report" | "appeal" | "music";
  id?: string;
}) {
  const [list, set] = useState<z.infer<typeof historySchema>>();
  const [details, view] = useState<
    z.infer<typeof reportStatus> | z.infer<typeof appealStatus>
  >();
  const [saved, local] = useState<SampleReceipt[]>();
  const [error, warn] = useState("");
  const [attempt, reload] = useState(0);
  useEffect(() => {
    let active = true;
    async function read() {
      if (sample) {
        const rows = history();
        if (mode === "music") {
          const owner = getDemo();
          if (
            !owner?.active ||
            owner.role !== "artist" ||
            !owner.studio?.some((s) =>
              s.submissions.some(
                (sub) => sub.id === id && sub.state === "changes_requested",
              ),
            )
          )
            throw Error();
        }
        if (
          mode &&
          mode !== "music" &&
          !rows.some(
            (r) => r.id === id && (r.kind === "appeal") === (mode === "appeal"),
          )
        )
          throw Error();
        local(rows);
        return;
      }
      if (mode === "music") return;
      if (mode) {
        const data = await request("me/" + mode + "s/" + id);
        const result = (mode === "report" ? reportStatus : appealStatus).parse(
          data,
        );
        if (result.id !== id) throw Error();
        if (active) view(result);
      } else {
        const result = historySchema.parse(await request("me/moderation"));
        if (active) set(result);
      }
    }
    read().catch((e) => {
      if (active)
        warn(
          e instanceof AccountError
            ? responseError(e)
            : "This case is unavailable.",
        );
    });
    return () => {
      active = false;
    };
  }, [sample, mode, id, attempt]);
  const previous = saved?.find((r) => r.kind === "appeal" && r.target === id);
  const rows = saved?.filter((r) => !mode || r.id === id);
  return (
    <div className="personal narrowCC caseBox">
      <Bar title="Reports and appeals" />
      {sample && (
        <p>Sample data · Only receipt details are saved in this browser.</p>
      )}
      {error ? (
        <>
          <p role="alert">{error}</p>
          {!sample && <Link href="/sign-in">Sign in ›</Link>}
        </>
      ) : mode === "music" && (!sample || saved) ? (
        <section>
          <h1>Appeal release decision</h1>
          <p>Submission · {id}</p>
          {previous ? (
            <Link href={root + "?appeal=" + previous.id}>
              View pending appeal ›
            </Link>
          ) : (
            <CaseForm music={id} sample={sample} />
          )}
        </section>
      ) : sample && rows ? (
        <>
          {!rows.length && <p>No sample reports or appeals yet.</p>}
          {rows.map((row) => (
            <section key={row.id}>
              <h2>
                {row.kind === "appeal" ? "Appeal pending" : "Report pending"}
              </h2>
              <p>
                {issues[row.category as Issue] ?? "Release decision"} ·{" "}
                {date(row.created_at)}
              </p>
              <small>Receipt · {row.id}</small>
              {!mode && (
                <Link
                  href={
                    root +
                    "?" +
                    (row.kind === "appeal" ? "appeal" : "report") +
                    "=" +
                    row.id
                  }
                >
                  View status ›
                </Link>
              )}
            </section>
          ))}
        </>
      ) : details ? (
        <section>
          <h1>{mode === "appeal" ? "Appeal status" : "Report status"}</h1>
          <p>
            {details.state.replaceAll("_", " ")} · {date(details.created_at)}
          </p>
          <small>Receipt · {id}</small>
          {"category" in details && <p>Issue · {details.category}</p>}
          {"outcome" in details && details.outcome && (
            <p>Outcome · {details.outcome}</p>
          )}
          {"request" in details && details.request && (
            <CaseForm info={details.request} />
          )}
        </section>
      ) : list ? (
        <>
          <p>
            Open a saved receipt link to check a report or appeal. Decisions
            affecting your account appear here.
          </p>
          {!list.items.length && !list.requests.length && (
            <p>No requests or decisions yet.</p>
          )}
          {list.requests.map((info) => (
            <section key={info.id}>
              <h2>Information requested</h2>
              <p>
                {info.category} · {info.kind} · {info.target}
              </p>
              <CaseForm info={info} />
            </section>
          ))}
          {list.items.map((item) => (
            <section key={item.id}>
              <h2>{item.action.replaceAll("_", " ")}</h2>
              <p>
                {item.category} · {item.kind} · {item.target}
              </p>
              <p>
                {date(item.issued)} · {item.state}
                {item.restricted ? " · Active restriction" : ""}
              </p>
              {item.appeal_until &&
                item.state === "resolved" &&
                (Date.parse(item.appeal_until) > Date.now() ? (
                  <details>
                    <summary>Appeal decision</summary>
                    <p>Appeal by {date(item.appeal_until)}</p>
                    <CaseForm decision={item.id} />
                  </details>
                ) : (
                  <p>Appeal window closed.</p>
                ))}
            </section>
          ))}
        </>
      ) : (
        <Loading label="Loading cases…" overlay />
      )}
      {!sample && mode !== "music" && (
        <button
          onClick={() => {
            warn("");
            set(undefined);
            view(undefined);
            reload((n) => n + 1);
          }}
        >
          Refresh status
        </button>
      )}
      {mode && <Link href={root}>Reports and appeals ›</Link>}
    </div>
  );
}
