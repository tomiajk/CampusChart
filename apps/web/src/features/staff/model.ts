import { z } from "zod";

export const update = z.object({
  id: z.uuid(),
  version: z.number().int().positive(),
  state: z.string(),
});
const base = update.extend({
  kind: z.string(),
  category: z.string(),
  due: z.string(),
});
const row = base.extend({
  queue: z.string(),
  priority: z.number(),
  overdue: z.boolean(),
  escalated: z.boolean(),
});
export const queue = z.object({ items: row.array().max(100) });
const note = z.object({
  explanation: z.string(),
  reference: z.string().nullish(),
});
const rights = z.object({
  authority: z.string(),
  work: z.string(),
  basis: z.string(),
  remedy: z.string(),
  declaration: z.boolean(),
});
export const detail = base.extend({
  target: z.string(),
  revision: z.string(),
  assigned_to_me: z.boolean().nullable(),
  reports: note
    .extend({ contact: z.string().nullish(), rights: rights.nullish() })
    .array()
    .nullable(),
  responses: note.extend({ at: z.string() }).array().nullable(),
  history: z
    .object({ state: z.string(), reason: z.string().nullish(), at: z.string() })
    .array()
    .nullable(),
  decisions: z
    .object({
      action: z.string(),
      hours: z.number(),
      issued: z.string().nullable(),
      appeal: z.string().nullish(),
      reference: z.string().nullish(),
    })
    .array()
    .nullable(),
});
export type Row = z.infer<typeof row>;
export type Case = z.infer<typeof detail>;
export const labels = {
  triage: "Triage",
  assign: "Assign to me",
  investigate: "Investigate",
  request_info: "Request information",
  extend: "Extend by 7 days",
  recuse: "Recuse",
  reject_proposal: "Reject proposal",
  approve: "Approve proposal",
  dismiss: "Dismiss",
  warn: "Issue warning",
  correct: "Request correction",
  refer: "Refer for specialist review",
  hold: "Place hold",
  suspend: "Suspend account",
  remove: "Remove permanently",
  release: "Release restriction",
  uphold: "Uphold",
  amend: "Amend",
  overturn: "Overturn",
  remand: "Return for review",
};
export type Action = keyof typeof labels;
export type Command = {
  action: Action;
  version: number;
  reason: string;
  hours: number;
};
export const transitions: Action[] = [
  "triage",
  "assign",
  "investigate",
  "request_info",
  "extend",
  "recuse",
  "reject_proposal",
];
export const timed = (action: Action) =>
  action === "hold" || action === "suspend";
export const words = (value: string) => value.replaceAll("_", " ");
export const when = (value: string) =>
  new Date(value).toLocaleString("en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
  });

// The queue has no appeal flag once assigned. Only the audited detail
// includes the appeal against the latest decision. A remand ends that appeal.
export function appealOf(item: Case) {
  return item.decisions?.at(-1)?.appeal;
}
export function actions(item: Case): Action[] {
  switch (item.state) {
    case "received":
      return ["triage"];
    case "triaged":
    case "appealed":
      return ["assign"];
    case "assigned":
      return item.assigned_to_me ? ["investigate", "recuse"] : [];
    case "awaiting":
      return item.assigned_to_me ? ["investigate", "extend", "recuse"] : [];
    case "pending_approval":
      return item.assigned_to_me ? [] : ["approve", "reject_proposal"];
    case "investigating": {
      if (!item.assigned_to_me) return [];
      const choices: Action[] = ["request_info", "recuse"];
      if (appealOf(item))
        return [...choices, "uphold", "amend", "overturn", "remand"];
      choices.push("dismiss", "warn", "correct", "refer");
      if (["song", "link"].includes(item.kind)) choices.push("hold", "remove");
      if (["artist", "account"].includes(item.kind)) choices.push("suspend");
      return choices;
    }
    case "resolved":
    case "closed": {
      const last = item.decisions?.at(-1);
      return last &&
        ["hold", "suspend", "remove", "uphold"].includes(last.action)
        ? ["release"]
        : [];
    }
    default:
      return [];
  }
}
export function needsApproval(item: Case, cmd: Command) {
  return (
    cmd.action === "remove" ||
    cmd.action === "suspend" ||
    (cmd.action === "hold" &&
      (cmd.hours !== 24 ||
        !["privacy", "threats", "compromise"].includes(item.category)))
  );
}
