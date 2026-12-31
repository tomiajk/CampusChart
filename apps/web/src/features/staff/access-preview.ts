import {
  permissions,
  standing,
  type Grant,
  type Approval,
  type EventRow,
  type Operation,
  type Proposal,
} from "./access";
const key = "cc.preview.staff-access";
const uid = (n: number) =>
  "00000000-0000-4000-8000-" + String(n).padStart(12, "0");
const now = (minutes = 0) =>
  new Date(Date.now() + minutes * 60000).toISOString();
type Preview = { grants: Grant[]; approvals: Approval[]; audit: EventRow[] };
export function clearPreview() {
  sessionStorage.removeItem(key);
}
function read(): Preview {
  const raw = sessionStorage.getItem(key);
  if (raw) return JSON.parse(raw);
  const data: Preview = {
    grants: ["owner", "access_admin", "moderator", "auditor"].map(
      (role, i) => ({
        id: uid(i + 11),
        account: uid(i + 1),
        role,
        scope: "*",
        version: 1,
        active: true,
        review_due: now(120 * 60),
        last_active: now(-30),
        expires_at: null,
        revoked_at: null,
      }),
    ),
    approvals: [
      {
        id: uid(21),
        target: uid(5),
        role: "music",
        scope: "*",
        minutes: 30,
        reference: "DEMO-105",
        version: 0,
        proposer: uid(2),
        approver: null,
        expires_at: now(1200),
      },
    ],
    audit: ["Review opened", "Access denied", "Grant proposed"].map(
      (summary, i) => ({
        id: 3 - i,
        environment: "preview",
        actor: uid(i + 1),
        role: ["moderator", "analyst", "access_admin"][i],
        operation: [
          "GET /staff/cases",
          "GET /staff/audit",
          "POST /staff/grants",
        ][i],
        target: uid(5),
        reason: "DEMO-105",
        request_id: "sample-" + i,
        outcome: [200, 403, 201][i],
        high_impact: i !== 1,
        occurred_at: now(-30 * (i + 1)),
        summary,
      }),
    ),
  };
  sessionStorage.setItem(key, JSON.stringify(data));
  return data;
}
export function sampleAccess(section: string, before: string) {
  const data = read();
  if (section === "dashboard")
    return {
      as_of: now(),
      accounts: 14823,
      artists: 617,
      songs: 2408,
      institutions: 42,
      open_cases: 5,
      overdue: 1,
      pending_approvals: data.approvals.filter((a) => !a.approver).length,
    };
  const rows =
    section === "grants"
      ? data.grants
      : section === "approvals"
        ? data.approvals
        : data.audit;
  const start = before
    ? rows.findIndex((row) => String(row.id) === before) + 1
    : 0;
  return {
    roles: Object.keys(permissions),
    items: rows.slice(start, start + 50),
  };
}
// Three fictional participants exercise the handoff. No staff identities or
// credentials are read from the real application in preview mode.
export function simulate(op: Operation, target: string, body?: Proposal) {
  const data = read();
  let id = target;
  let actor = uid(1);
  if (op === "propose" && body) {
    if (
      body.account_id === actor ||
      (data.grants.find((g) => g.account === body.account_id)?.version ?? 0) !==
        body.version
    )
      throw Error();
    id = crypto.randomUUID();
    data.approvals.unshift({
      id,
      target: body.account_id,
      role: body.role,
      scope: body.scope,
      minutes: body.minutes,
      version: body.version,
      reference: "DEMO-REQUEST",
      proposer: actor,
      approver: null,
      expires_at: now(1440),
    });
  } else if (op === "revoke") {
    const grant = data.grants.find((g) => g.id === target);
    if (
      !grant ||
      grant.revoked_at ||
      (grant.role === "owner" &&
        !data.grants.some(
          (g) =>
            g.role === "owner" &&
            g.account !== grant.account &&
            standing(g) === "Active",
        ))
    )
      throw Error();
    grant.revoked_at = now();
    for (const row of data.grants)
      if (row.account === grant.account) row.version++;
  } else {
    const a = data.approvals.find((row) => row.id === target);
    if (
      !a ||
      Date.parse(a.expires_at) <= Date.now() ||
      (data.grants.find((g) => g.account === a.target)?.version ?? 0) !==
        a.version
    )
      throw Error();
    if (op === "approve" && !a.approver) {
      actor = a.proposer === uid(1) ? uid(2) : uid(1);
      if (actor === a.target) throw Error();
      a.approver = actor;
    } else if (op === "accept" && a.approver) {
      actor = a.target;
      id = crypto.randomUUID();
      data.approvals = data.approvals.filter((r) => r !== a);
      for (const row of data.grants) if (row.account === actor) row.version++;
      data.grants.unshift({
        id,
        account: actor,
        role: a.role,
        scope: a.scope,
        active: true,
        version: a.version + 1,
        review_due: now(90 * 1440),
        last_active: now(),
        expires_at: a.minutes ? now(a.minutes) : null,
        revoked_at: null,
      });
    } else throw Error();
  }
  data.audit.unshift({
    id: data.audit[0].id + 1,
    environment: "preview",
    actor,
    role: op === "accept" ? "invitee" : "access_admin",
    operation: op,
    target,
    reason: "DEMO-REQUEST",
    request_id: crypto.randomUUID(),
    outcome: 200,
    high_impact: true,
    occurred_at: now(),
  });
  sessionStorage.setItem(key, JSON.stringify(data));
  return id;
}
