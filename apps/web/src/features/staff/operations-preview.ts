import {
  next,
  type Change,
  type Incident,
  type Alert,
  type Snapshot,
} from "./operations-model";
const key = "cc.preview.staff.operations";
const owner = "00000000-0000-4000-8000-000000000007";
const time = (minutes = 0) =>
  new Date(Date.now() - minutes * 60000).toISOString();
type Data = {
  incidents: Incident[];
  alerts: Alert[];
  leases: Snapshot["expired_leases"];
  queued: number;
};
function open(severity: number, minutes = 0): Incident {
  return {
    id: crypto.randomUUID(),
    owner,
    severity,
    version: 1,
    state: "open",
    created_at: time(minutes),
    timeline: [
      {
        actor: owner,
        reference: "DEMO-OPEN",
        version: 1,
        occurred_at: time(minutes),
        state: "open",
      },
    ],
  };
}
function read(): Data {
  const raw = sessionStorage.getItem(key);
  if (raw) return JSON.parse(raw);
  const data = {
    incidents: [open(2, 48)],
    alerts: [
      { id: 28, kind: "staff_access_denied", created_at: time(7) },
      { id: 21, kind: "grant_changed", created_at: time(37) },
    ],
    leases: [{ notice: 415, attempts: 2 }],
    queued: 12,
  };
  sessionStorage.setItem(key, JSON.stringify(data));
  return data;
}
export function resetPreview() {
  sessionStorage.removeItem(key);
}
export function sampleRead(path: string, before: string) {
  const data = read();
  if (path !== "operations") {
    const rows = path === "incidents" ? data.incidents : data.alerts;
    const start = before
      ? rows.findIndex((row) => String(row.id) === before) + 1
      : 0;
    return { items: rows.slice(start, start + 50) };
  }
  const enabled = [
    "staff.operations",
    "notifications.inbox",
    "moderation.review",
    "charts.current",
  ];
  return {
    environment: "Preview",
    as_of: time(),
    enabled,
    configuration_history: [
      { enabled, observed_at: time(60) },
      { enabled: enabled.slice(1), observed_at: time(120) },
    ],
    heartbeat: { healthy: true, observed_at: time(1) },
    expired_leases: data.leases,
    queued_mail: data.queued,
    failed_mail: 2,
    oldest_delivery: time(18),
    incidents: data.incidents.filter((i) => i.state !== "closed").length,
    security_alerts: data.alerts.length,
    providers: { queued: 6, completed: 82, failed: 1 },
  };
}
export function simulate(c: Change) {
  const data = read();
  if (c.type === "open") data.incidents.unshift(open(c.severity));
  if (c.type === "advance") {
    const row = data.incidents.find((i) => i.id === c.row.id);
    if (!row || row.version !== c.row.version) throw Error();
    const state = next[row.state];
    if (!state) throw Error();
    row.state = state;
    row.version++;
    row.timeline?.push({
      actor: owner,
      state,
      version: row.version,
      reference: "DEMO-" + row.version,
      occurred_at: time(),
    });
  }
  if (c.type === "review")
    data.alerts = data.alerts.filter((a) => a.id !== c.id);
  if (c.type === "retry") {
    data.leases = data.leases.filter((l) => l.notice !== c.notice);
    data.queued++;
  }
  sessionStorage.setItem(key, JSON.stringify(data));
}
