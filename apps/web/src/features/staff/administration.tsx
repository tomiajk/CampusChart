"use client";
import { Loading } from "../../components/loading";
import { Users, Mic2, Music2, School, ClipboardList, Hourglass, ShieldCheck,
  Disc3, Radio, ChartColumn, ArrowUpRight, RefreshCw, LogOut } from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { z } from "zod";
import { AccountError, request } from "../../services/account";
import { StaffNav } from "./nav";
import { Session } from "./session";
import { when, words } from "./model";
import {
  grant,
  approval,
  event,
  dashboard,
  endpoint,
  permissions,
  reference,
  result,
  type Write,
  type Snapshot,
  type EventRow,
  type Grant,
  type Approval,
} from "./access";
import { clearPreview, sampleAccess, simulate } from "./access-preview";
import { Grants, Approvals, Invitation } from "./grants";

type View = "Administration" | "Roles" | "Audit logs" | "Invitations";
type Section =
  "dashboard" | "roles" | "audit" | "grants" | "approvals" | "invite";
type Data = {
  snapshot?: Snapshot;
  roles?: string[];
  grants?: Grant[];
  approvals?: Approval[];
  audit?: EventRow[];
};
const sections = {
  Administration: "dashboard",
  Roles: "roles",
  "Audit logs": "audit",
  Invitations: "invite",
} as const;
async function load(
  section: Section,
  before: string,
  sample: boolean,
): Promise<Data> {
  if (section === "invite") return {};
  const get = (name: string, cursor = "") =>
    sample
      ? sampleAccess(name, cursor)
      : request(
          "staff/" +
            name +
            (cursor ? "?before=" + encodeURIComponent(cursor) : ""),
        );
  if (section === "dashboard")
    return { snapshot: dashboard.parse(await get(section)) };
  if (section === "audit")
    return {
      audit: z
        .object({ items: event.array() })
        .parse(await get(section, before)).items,
    };
  if (section === "approvals")
    return {
      approvals: z
        .object({ items: approval.array() })
        .parse(await get(section, before)).items,
    };
  const roles = z
    .object({ roles: z.string().array() })
    .parse(await get("roles")).roles;
  if (section === "roles") return { roles };
  return {
    roles,
    grants: z.object({ items: grant.array() }).parse(await get(section, before))
      .items,
  };
}
function Audit({ items }: { items: EventRow[] }) {
  const [term, search] = useState("");
  const [impact, filter] = useState(false);
  const visible = items.filter(
    (e) =>
      (!impact || e.high_impact) &&
      [
        e.operation,
        e.reason,
        e.role,
        e.actor,
        e.target,
        e.request_id,
        String(e.outcome),
      ].some((v) => v.toLowerCase().includes(term.trim().toLowerCase())),
  );
  return (
    <>
      <div className="staffPanel caseBox">
        <h2>Staff events</h2>
        <p>Read-only · Newest first. Filters apply to this page.</p>
        <label>
          Search events
          <input
            type="search"
            value={term}
            onChange={(e) => search(e.target.value)}
            placeholder="Operation, account or reference"
          />
        </label>
        <label className="caseCheck">
          <input
            type="checkbox"
            checked={impact}
            onChange={(e) => filter(e.target.checked)}
          />
          High impact only
        </label>
      </div>
      {!visible.length && !!items.length && (
        <p>No matching events on this page.</p>
      )}
      {visible.map((e) => (
        <details className="staffPanel" key={e.id}>
          <summary>
            <span className="grantCC">{e.outcome}</span> {e.operation}{" "}
            {e.high_impact ? "· High impact" : ""}
            <small>
              {when(e.occurred_at)} · {words(e.role)} · {e.environment}
            </small>
          </summary>
          <p>Event · {e.id}</p>
          <p>Actor · {e.actor}</p>
          <p>Target · {e.target || "None"}</p>
          <p>Audit reference · {e.reason || "None"}</p>
          <p>Request · {e.request_id}</p>
          {e.approval && <p>Approval · {e.approval}</p>}
          {e.summary && <p>{e.summary}</p>}
        </details>
      ))}
    </>
  );
}
const metrics = [
  ["accounts", Users, "Accounts"], ["artists", Mic2, "Artists"],
  ["songs", Music2, "Public songs"], ["institutions", School, "Campuses"],
  ["open_cases", ClipboardList, "Open cases"], ["overdue", Hourglass, "Overdue"],
  ["pending_approvals", ShieldCheck, "Pending approvals"], ["recordings", Disc3, "Recordings"],
  ["chart_activations", Radio, "Active chart rules"], ["chart_editions", ChartColumn, "Chart editions"],
] as const;

export function Administration({
  view,
  sample,
}: {
  view: View;
  sample: boolean;
}) {
  const [section, select] = useState<Section>(sections[view]);
  const [data, set] = useState<Data>();
  const [error, warn] = useState("");
  const [login, auth] = useState(false);
  const [message, say] = useState("");
  const [busy, wait] = useState(false);
  const [cursors, page] = useState([""]);
  const [revision, refresh] = useState(0);
  const before = cursors.at(-1) ?? "";
  function reset(next: Section = section, pages = [""]) {
    select(next);
    page(pages);
    set(undefined);
    warn("");
    auth(false);
    say("");
    refresh((n) => n + 1);
  }
  function fail(e: unknown) {
    set(undefined);
    const code = e instanceof AccountError ? e.status : 0;
    auth(!sample && section !== "invite" && (code === 401 || code === 403));
    warn(
      code === 401
        ? "Sign in with your account to continue."
        : code === 403
          ? "Staff verification or a different role is required for this action."
          : code === 409
            ? "The account changed, the invitation expired or the final owner is protected. Refresh before retrying."
            : code === 404
              ? "This staff feature or record is unavailable."
              : code === 422
                ? "Check the account, scope and duration."
                : "Unable to confirm this action. Check the reference and refresh before retrying.",
    );
  }
  useEffect(() => {
    let current = true;
    async function open() {
      try {
        return await load(section, before, sample);
      } catch (e) {
        // Reuse an existing staff session. Only the staging founder can
        // establish a missing session here. Never retry a mutation.
        if (
          !current ||
          sample ||
          section !== "dashboard" ||
          !(e instanceof AccountError) ||
          e.status !== 403
        )
          throw e;
        const access = (await request("me/staff-preparation")) as {
          founder_direct?: boolean;
          dashboard_access?: boolean;
        };
        if (
          !current ||
          access?.founder_direct !== true ||
          access.dashboard_access !== true
        )
          throw e;
        await request("staff/session", "POST");
        return load(section, before, sample);
      }
    }
    open()
      .then((d) => {
        if (current) set(d);
      })
      .catch((e) => {
        if (current) fail(e);
      });
    return () => {
      current = false;
    };
  }, [revision, section, before, sample]);
  const write: Write = async (op, ref, target, body) => {
    if (busy) return;
    wait(true);
    say("");
    warn("");
    try {
      const path = endpoint(op, target);
      reference.parse(ref);
      let id = target;
      if (sample) id = simulate(op, target, body);
      else {
        const response = await request(
          "staff/" + path,
          op === "revoke" ? "DELETE" : "POST",
          body,
          undefined,
          ref,
        );
        if (op !== "revoke") {
          const out = result.parse(response);
          if (
            out.state !==
              (
                {
                  propose: "pending",
                  approve: "invited",
                  accept: "granted",
                } as const
              )[op] ||
            (op === "approve" && out.id !== target)
          )
            throw Error();
          id = out.id;
        }
      }
      reset(op === "propose" ? "approvals" : section);
      say(
        op === "propose"
          ? "Proposal submitted for independent approval."
          : op === "approve"
            ? "Invitation approved · " + id
            : op === "accept"
              ? "Invitation accepted. Open a new staff session to use your grant."
              : "Grant revoked. The previous staff session is invalid.",
      );
    } catch (e) {
      fail(e);
    } finally {
      wait(false);
    }
  };
  async function logout() {
    wait(true);
    set(undefined);
    try {
      await request("staff/session", "DELETE");
      window.location.replace("/account");
    } catch (e) {
      fail(e);
      wait(false);
    }
  }
  const rows = data?.audit ?? data?.approvals ?? data?.grants;
  return (
    <article className="personal staffCC adminCC">
      <small>
        {sample
          ? "Staff preview · Fictional access only"
          : "Staff workspace · Confidential"}
      </small>
      <h1>{view === "Roles" ? "Roles and permissions" : view}</h1>
      <StaffNav active={view} />
      <div className="staffTools">
        <button className="dashButton" disabled={busy} onClick={() => reset()}>
          <RefreshCw size={16} /> Refresh
        </button>
        {sample ? (
          <button
            className="dashButton"
            disabled={busy}
            onClick={() => {
              clearPreview();
              reset();
            }}
          >
            Reset preview
          </button>
        ) : (
          <button className="dashButton" disabled={busy} onClick={logout}>
            <LogOut size={16} /> End staff session
          </button>
        )}
      </div>
      {view === "Roles" && (
        <div className="accessTabs">
          {(["roles", "grants", "approvals"] as const).map((name) => (
            <button
              key={name}
              className="dashButton"
              disabled={busy}
              aria-pressed={section === name}
              onClick={() => reset(name)}
            >
              {name === "roles"
                ? "Catalogue"
                : name === "grants"
                  ? "Grants"
                  : "Approvals"}
            </button>
          ))}
        </div>
      )}
      {view === "Roles" && (
        <>
          <Link className="lineCC" href="/staff/invitations" prefetch={false}>
            Accept staff invitation ›
          </Link>
          <Link className="lineCC" href="/staff/prepare" prefetch={false}>
            Prepare for staff access ›
          </Link>
        </>
      )}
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
      {!error && !data && <Loading label="Loading staff records…" overlay />}
      {data?.snapshot && (
        <>
          <div className="snapshotTitle">
            <div>
              <h2>Platform snapshot</h2>
              <p>As of {when(data.snapshot.as_of)}</p>
            </div>
            <img alt="" src="/chart-192.png" width={96} height={96} />
          </div>
          <div className="staffStats overviewStats">
            {metrics.map(([key, Icon, label]) => {
              const value = data.snapshot?.[key];
              return value === undefined ? null : (
                <div key={key} data-attention={value > 0 ? key : undefined}>
                  <Icon aria-hidden size={18} />
                  <small>{label}</small>
                  <strong>{value.toLocaleString()}</strong>
                </div>
              );
            })}
          </div>
          <h2>Review queues</h2>
          <div className="reviewLinks">
            {([
              ["Music submissions", "submissions", Music2], ["Artist verification", "artists", ShieldCheck],
              ["Moderation cases", "moderation", ClipboardList], ["Edition review", "charts/review", Disc3],
            ] as const).map(([name, slug, Icon]) =>
              <Link key={slug} prefetch={false} href={"/staff/" + slug}><Icon size={18} aria-hidden />{name}<ArrowUpRight size={17} /></Link>
            )}
          </div>
          {data.snapshot.chart_editions === 0 && (
            <section className="caseBox chartGuide">
              <h3>First chart</h3>
              {data.snapshot.songs === 0 && (
                <p>
                  {data.snapshot.recordings === 0
                    ? "An artist must submit a recording from a separate artist account."
                    : "No releases are public yet. Check submissions and scheduled releases."}
                </p>
              )}
              <p>
                {data.snapshot.chart_activations === 0
                  ? "A ranking simulation needs independent approval before a chart period starts."
                  : "After an eligible period closes, prepare an edition for a different publisher to review."}
              </p>
              <Link href="/staff/submissions">Release review</Link>
              <Link href="/staff/ranking">Ranking simulations</Link>
              <Link href="/staff/charts">Chart publication</Link>
            </section>
          )}
          <Link className="lineCC" prefetch={false} href="/staff/roles">
            Manage roles and permissions ›
          </Link>
          <Link className="lineCC" prefetch={false} href="/staff/audit">
            Review audit logs ›
          </Link>
        </>
      )}
      <fieldset disabled={busy} key={revision}>
        {section === "roles" && data?.roles && (
          <div className="staffPanel">
            <h2>Role catalogue</h2>
            <p>
              Permissions are fixed by the deployment. Grant access to a
              verified account under Grants.
            </p>
            {data.roles.map((r) => (
              <div className="staffNote" key={r}>
                <strong>{words(r)}</strong>
                <p>{permissions[r] ?? "Permission details unavailable"}</p>
              </div>
            ))}
          </div>
        )}
        {data?.grants && (
          <Grants roles={data.roles ?? []} items={data.grants} write={write} />
        )}
        {data?.approvals && (
          <Approvals items={data.approvals} sample={sample} write={write} />
        )}
        {data?.audit && <Audit items={data.audit} />}
        {section === "invite" && data && !message && (
          <Invitation sample={sample} write={write} />
        )}
      </fieldset>
      {rows && !rows.length && <p>No records on this page.</p>}
      <div className="staffTools">
        {cursors.length > 1 && (
          <button
            className="dashButton"
            disabled={busy}
            onClick={() => reset(section, cursors.slice(0, -1))}
          >
            Previous page
          </button>
        )}
        {rows?.length === 50 && (
          <button
            className="dashButton"
            disabled={busy}
            onClick={() => reset(section, [...cursors, String(rows[49].id)])}
          >
            Next page
          </button>
        )}
      </div>
    </article>
  );
}
