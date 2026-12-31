import {
  actions,
  detail,
  needsApproval,
  timed,
  transitions,
  type Case,
  type Command,
  type Row,
} from "./model";

type Ticket = Case & Row;
const key = "cc.preview.staff.v1";
const hours = (n: number) => new Date(Date.now() + n * 3600000).toISOString();
function fixtures(): Ticket[] {
  return [
    [
      "song",
      "privacy",
      "safety",
      "received",
      "An upload includes a private phone number.",
      -1,
    ],
    [
      "credit",
      "credits",
      "general",
      "appealed",
      "The original artist credit was incomplete.",
      4,
    ],
    [
      "link",
      "rights",
      "rights",
      "triaged",
      "I represent the original recording and dispute this upload.",
      12,
    ],
    [
      "artist",
      "impersonation",
      "general",
      "investigating",
      "This profile uses another artist’s identity.",
      24,
    ],
    [
      "song",
      "explicit",
      "general",
      "pending_approval",
      "Review the proposed hold on the recording.",
      48,
    ],
  ].map(([kind, category, queue, state, explanation, due], i) => {
    const id = "00000000-0000-4000-8000-00000000000" + i;
    const issued = hours(-12);
    return {
      id,
      kind: String(kind),
      category: String(category),
      queue: String(queue),
      state: String(state),
      version: 1,
      due: hours(Number(due)),
      priority: Math.min(i + 1, 3),
      overdue: Number(due) < 0,
      escalated: i === 0,
      assigned_to_me: i === 3,
      revision: "1",
      target: [
        "After Hours",
        "City Lights",
        "Sample recording",
        "Kayo",
        "Night Bus",
      ][i],
      reports: [
        {
          explanation: String(explanation),
          rights:
            i === 2
              ? {
                  authority: "Sample label representative",
                  work: "Original master",
                  basis: "Exclusive licence",
                  remedy: "Remove the disputed link",
                  declaration: true,
                }
              : null,
        },
      ],
      responses:
        i === 1
          ? [
              {
                explanation: "The artist supplied corrected credits.",
                at: issued,
              },
            ]
          : [],
      history: [
        { state: String(state), at: issued, reason: "Sample case opened" },
      ],
      decisions:
        i === 1
          ? [
              {
                action: "correct",
                hours: 0,
                issued,
                appeal:
                  "The missing credit was included before the correction request.",
              },
            ]
          : i === 4
            ? [{ action: "hold", hours: 168, issued: null }]
            : [],
    };
  });
}
// The preview uses fictional cases only. Never copy personal reports or
// private reviewer text into the simulated queue.
function read(): Ticket[] {
  const raw = sessionStorage.getItem(key);
  if (raw) return JSON.parse(raw);
  const data = fixtures();
  sessionStorage.setItem(key, JSON.stringify(data));
  return data;
}
export function reset() {
  sessionStorage.removeItem(key);
}
export function preview(id?: string) {
  const all = read();
  if (id) return detail.parse(all.find((t) => t.id === id));
  return {
    items: all
      .filter(
        (t) =>
          !["dismissed", "handed_off", "released"].includes(t.state) &&
          (!["resolved", "closed"].includes(t.state) ||
            actions(t).includes("release")),
      )
      .map((t) => ({ ...t, overdue: Date.parse(t.due) < Date.now() })),
  };
}
export function apply(id: string, cmd: Command) {
  const all = read(),
    t = all.find((row) => row.id === id);
  if (
    !t ||
    t.version !== cmd.version ||
    !actions(t).includes(cmd.action) ||
    !cmd.reason.trim() ||
    (timed(cmd.action) && ![24, 168, 720].includes(cmd.hours))
  )
    throw Error();
  const action = cmd.action;
  const next: Partial<Record<typeof action, string>> = {
    triage: "triaged",
    assign: "assigned",
    investigate: "investigating",
    request_info: "awaiting",
    extend: "awaiting",
    recuse: "triaged",
    reject_proposal: "triaged",
    dismiss: "dismissed",
    remand: "triaged",
    uphold: "closed",
    overturn: "closed",
    amend: "closed",
    release: "released",
  };
  const pending = needsApproval(t, cmd);
  t.state = pending ? "handed_off" : (next[action] ?? "resolved");
  if (action === "assign") t.assigned_to_me = true;
  if (t.state === "triaged") t.assigned_to_me = false;
  if (action === "request_info") t.due = hours(168);
  if (action === "extend")
    t.due = new Date(
      Math.max(Date.now(), Date.parse(t.due)) + 168 * 3600000,
    ).toISOString();
  if (action === "approve") {
    const proposal = t.decisions?.at(-1);
    if (proposal) proposal.issued = hours(0);
  } else if (!transitions.includes(action)) {
    t.decisions?.push({
      action,
      hours: cmd.hours,
      issued: pending ? null : hours(0),
    });
  }
  t.history?.push({
    state: t.state,
    at: hours(0),
    reason: "Sample review action",
  });
  t.version++;
  sessionStorage.setItem(key, JSON.stringify(all));
  return t;
}
