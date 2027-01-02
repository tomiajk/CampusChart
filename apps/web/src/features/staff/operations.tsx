"use client";
import { Loading } from "../../components/loading";
import Link from "next/link";
import { useEffect, useState } from "react";
import { AccountError, request } from "../../services/account";
import { StaffNav } from "./nav";
import { Reference } from "./grants";
import { reference } from "./access";
import { Session } from "./session";
import { when, words } from "./model";
import { sampleRead, simulate, resetPreview } from "./operations-preview";
import {
  alerts,
  incidents,
  snapshot,
  command,
  paths,
  queued,
  updated,
  next,
  type Alert,
  type Incident,
  type Snapshot,
  type View,
  type Change,
} from "./operations-model";

type Records = { stats?: Snapshot; alerts?: Alert[]; incidents?: Incident[] };
type Save = (change: Change, ref: string) => void;

function Action({
  label,
  help,
  save,
  change,
}: {
  label: string;
  help: string;
  save: Save;
  change: Change;
}) {
  return (
    <details>
      <summary>{label}</summary>
      <form
        className="caseBox"
        onSubmit={(e) => {
          e.preventDefault();
          const data = new FormData(e.currentTarget);
          save(
            change.type === "open"
              ? { type: "open", severity: Number(data.get("severity")) }
              : change,
            String(data.get("reference")),
          );
        }}
      >
        <p>{help}</p>
        {change.type === "open" && (
          <label>
            Severity
            <select required name="severity" defaultValue="">
              <option value="">Select severity</option>
              {[1, 2, 3, 4].map((n) => (
                <option value={n} key={n}>
                  S{n}
                </option>
              ))}
            </select>
          </label>
        )}
        <Reference />
        <button className="caseSubmit">Confirm {label.toLowerCase()}</button>
      </form>
    </details>
  );
}

function Dashboard({ data, save }: { data: Snapshot; save: Save }) {
  const beat = data.heartbeat;
  return (
    <>
      <h2>Service snapshot</h2>
      <p>
        {data.environment} · As of {when(data.as_of)}
      </p>
      <div className="staffStats">
        <div>
          <small>Queued mail</small>
          <strong>{data.queued_mail}</strong>
        </div>
        <div>
          <small>Failed mail</small>
          <strong>{data.failed_mail}</strong>
        </div>
        <div>
          <Link prefetch={false} href="/staff/operations/alerts">
            <small>Security alerts ↗</small>
            <strong>{data.security_alerts}</strong>
          </Link>
        </div>
        <div>
          <Link prefetch={false} href="/staff/operations/incidents">
            <small>Open incidents ↗</small>
            <strong>{data.incidents}</strong>
          </Link>
        </div>
      </div>
      <div className="staffColumns">
        <div>
          <section className="staffPanel">
            <h2>Worker heartbeat</h2>
            {beat ? (
              <>
                <span className={"grantCC" + (beat.healthy ? " ok" : "")}>
                  {beat.healthy
                    ? "Healthy at last check"
                    : "Unhealthy at last check"}
                </span>
                <p>Last observed · {when(beat.observed_at)}</p>
              </>
            ) : (
              <p>No heartbeat recorded.</p>
            )}
            <p>
              Oldest identity delivery ·{" "}
              {data.oldest_delivery ? when(data.oldest_delivery) : "None"}
            </p>
          </section>
          <section className="staffPanel">
            <h2>Expired mail leases</h2>
            {!data.expired_leases.length && (
              <p>No expired leases to recover.</p>
            )}
            {data.expired_leases.map((l) => (
              <div className="staffNote" key={l.notice}>
                <strong>
                  Notice {l.notice} · Attempt {l.attempts}
                </strong>
                <Action
                  label="Retry delivery"
                  help="Queue this expired lease for a worker eligibility check. Delivery is not guaranteed."
                  change={{ type: "retry", ...l }}
                  save={save}
                />
              </div>
            ))}
          </section>
        </div>
        <div>
          <section className="staffPanel">
            <h2>Provider sync</h2>
            {!Object.keys(data.providers).length && (
              <p>No provider jobs recorded.</p>
            )}
            {Object.entries(data.providers).map(([status, n]) => (
              <div className="lineCC" key={status}>
                {words(status)}
                <b>{n}</b>
              </div>
            ))}
          </section>
          <section className="staffPanel">
            <h2>Configuration</h2>
            <p>Read-only · Managed by deployment</p>
            <details>
              <summary>Enabled capabilities ({data.enabled.length})</summary>
              {data.enabled.map((name) => (
                <p key={name}>{name}</p>
              ))}
            </details>
            <details>
              <summary>Configuration history</summary>
              {!data.configuration_history.length && (
                <p>No history recorded.</p>
              )}
              {data.configuration_history.map((row) => (
                <div className="staffNote" key={row.observed_at}>
                  <strong>{when(row.observed_at)}</strong>
                  <p>{row.enabled.join(" · ") || "No enabled capabilities"}</p>
                </div>
              ))}
            </details>
          </section>
        </div>
      </div>
    </>
  );
}

function Incidents({ items, save }: { items: Incident[]; save: Save }) {
  const [filter, choose] = useState("");
  const visible = items.filter((row) => !filter || filter === row.state);
  return (
    <>
      <section className="staffPanel">
        <Action
          label="Open incident"
          help="You will own the incident. Use a tracking reference for follow-up."
          change={{ type: "open", severity: 1 }}
          save={save}
        />
        <div className="staffFilters">
          <label>
            Status on this page
            <select value={filter} onChange={(e) => choose(e.target.value)}>
              <option value="">All statuses</option>
              {Object.keys(next).map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
          </label>
        </div>
      </section>
      {!visible.length && <p>No incidents in this view.</p>}
      {visible.map((row) => {
        const state = next[row.state];
        return (
          <section className="staffPanel" key={row.id}>
            <span className={"grantCC" + (state ? "" : " ok")}>
              S{row.severity} · {row.state}
            </span>
            <h3>Incident · {row.id}</h3>
            <p>Owner · {row.owner}</p>
            <p>
              Opened {when(row.created_at)} · Version {row.version}
            </p>
            <details>
              <summary>Incident timeline</summary>
              {row.timeline?.length ? (
                row.timeline.map((t) => (
                  <div className="staffNote" key={t.version}>
                    <strong>
                      {t.state} · v{t.version}
                    </strong>
                    <p>
                      {when(t.occurred_at)} · {t.reference}
                    </p>
                    <small>Actor · {t.actor}</small>
                  </div>
                ))
              ) : (
                <p>No history available.</p>
              )}
            </details>
            {state && (
              <Action
                label={"Mark " + state}
                help="Only the incident owner can advance this record. Enter a new tracking reference for this step."
                change={{ type: "advance", row }}
                save={save}
              />
            )}
          </section>
        );
      })}
    </>
  );
}

export function Operations({ view, sample }: { view: View; sample: boolean }) {
  const [data, set] = useState<Records>();
  const [pages, page] = useState([""]);
  const [revision, reload] = useState(0);
  const [error, warn] = useState("");
  const [message, say] = useState("");
  const [login, auth] = useState(false);
  const [busy, wait] = useState(false);
  const before = pages.at(-1) ?? "";
  function reset(stack = [""]) {
    set(undefined);
    warn("");
    say("");
    auth(false);
    page(stack);
    reload((n) => n + 1);
  }
  function fail(e: unknown) {
    set(undefined);
    const code = e instanceof AccountError ? e.status : 0;
    auth(!sample && (code === 401 || code === 403));
    warn(
      code === 409
        ? "This record changed or you cannot perform this action. Refresh to check its status."
        : code === 401 || code === 403
          ? "Sign in with fresh operator access to continue."
          : code === 404
            ? "Staff operations are unavailable."
            : "Could not confirm the operation. Refresh before trying again.",
    );
  }
  useEffect(() => {
    let active = true;
    async function read() {
      const path = paths[view];
      const result = sample
        ? sampleRead(path, before)
        : await request(
            "staff/" +
              path +
              (before ? "?before=" + encodeURIComponent(before) : ""),
          );
      if (!active) return;
      if (view === "Operations") set({ stats: snapshot.parse(result) });
      else if (view === "Incidents")
        set({ incidents: incidents.parse(result).items });
      else set({ alerts: alerts.parse(result).items });
    }
    read().catch((e) => {
      if (active) fail(e);
    });
    return () => {
      active = false;
    };
  }, [sample, view, before, revision]);
  async function save(change: Change, ref: string) {
    if (busy) return;
    wait(true);
    say("");
    try {
      const cmd = command(change);
      reference.parse(ref);
      if (sample) simulate(change);
      else {
        const response = await request(
          "staff/" + cmd.path,
          cmd.method,
          cmd.body,
          undefined,
          ref,
        );
        if (change.type === "retry") queued.parse(response);
        if (change.type === "advance" || change.type === "open") {
          const result = updated.parse(response);
          if (
            change.type === "advance" &&
            (result.id !== change.row.id ||
              result.version !== change.row.version + 1 ||
              result.state !== next[change.row.state])
          )
            throw Error();
          if (change.type === "open" && result.state !== "open") throw Error();
        }
      }
      reset(change.type === "open" ? [""] : pages);
      say(
        change.type === "retry"
          ? "Recovery queued for worker review."
          : change.type === "review"
            ? "Security alert reviewed."
            : change.type === "open"
              ? "Incident opened."
              : "Incident marked " + next[change.row.state] + ".",
      );
    } catch (e) {
      fail(e);
    } finally {
      wait(false);
    }
  }
  async function logout() {
    wait(true);
    set(undefined);
    try {
      await request("staff/session", "DELETE");
      window.location.replace("/account");
    } catch {
      warn("Staff sign-out could not be confirmed. Try again.");
      wait(false);
    }
  }
  const rows = data?.alerts ?? data?.incidents;
  return (
    <article className="personal staffCC adminCC operationsCC">
      <small>
        {sample
          ? "Staff preview · Fictional operations"
          : "Staff workspace · Confidential"}
      </small>
      <h1>{view}</h1>
      <StaffNav active={view} />
      <div className="staffTools">
        <button className="dashButton" disabled={busy} onClick={() => reset()}>
          Refresh
        </button>
        {sample ? (
          <button
            className="dashButton"
            disabled={busy}
            onClick={() => {
              resetPreview();
              reset();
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
      {!error && !data && <Loading label="Loading operations…" overlay />}
      <fieldset key={revision} disabled={busy}>
        {data?.stats && <Dashboard data={data.stats} save={save} />}
        {data?.alerts && (
          <>
            <p>Unreviewed alerts · Newest first</p>
            {!data.alerts.length && <p>No unreviewed alerts on this page.</p>}
            {data.alerts.map((alert) => (
              <section className="staffPanel" key={alert.id}>
                <h3>{words(alert.kind)}</h3>
                <p>
                  Alert {alert.id} · {when(alert.created_at)}
                </p>
                <Action
                  label="Mark reviewed"
                  help="Confirm you have investigated this alert. You cannot review an alert about your own account."
                  save={save}
                  change={{ type: "review", id: alert.id }}
                />
              </section>
            ))}
          </>
        )}
        {data?.incidents && <Incidents items={data.incidents} save={save} />}
      </fieldset>
      <div className="staffTools">
        {pages.length > 1 && (
          <button
            disabled={busy}
            className="dashButton"
            onClick={() => reset(pages.slice(0, -1))}
          >
            Previous page
          </button>
        )}
        {rows?.length === 50 && (
          <button
            disabled={busy}
            className="dashButton"
            onClick={() => reset([...pages, String(rows[49].id)])}
          >
            Next page
          </button>
        )}
      </div>
    </article>
  );
}
