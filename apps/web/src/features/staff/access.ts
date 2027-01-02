import { z } from "zod";
export const permissions: Record<string, string> = {
  owner: "Govern access and read the platform dashboard",
  access_admin: "Propose, approve and revoke staff grants",
  support: "Look up masked accounts with a case reference",
  institutions: "Manage the institution directory",
  music: "Review music submissions",
  integrations: "Review recording links",
  moderator: "Review general and safety cases",
  rights: "Review ownership and rights cases",
  appeals: "Review appeals independently",
  integrity: "Review integrity cases and ranking decisions",
  publisher: "Approve and publish charts",
  awards: "Review and correct awards",
  editor: "Manage editorial picks",
  communications: "Reserved for future communications",
  analyst: "Read the platform dashboard",
  operator: "Review operations, alerts and incidents",
  auditor: "Read redacted audit events",
};
export const scoped = new Set([
  "institutions",
  "music",
  "integrations",
  "moderator",
  "rights",
  "appeals",
  "integrity",
  "publisher",
  "editor",
  "support",
]);
const id = z.uuid();
export const reference = z.string().regex(/^[A-Za-z][A-Za-z0-9_-]{2,79}$/);
export const proposal = z
  .object({
    account_id: id,
    role: z.string().min(1),
    scope: z.union([z.literal("*"), id]),
    minutes: z.number().int().min(0).max(60),
    version: z.number().int().nonnegative(),
  })
  .refine(
    (g) =>
      (g.scope === "*" || scoped.has(g.role)) &&
      (g.role !== "owner" || g.minutes === 0),
  );
export type Proposal = z.infer<typeof proposal>;
export const grant = z.object({
  id,
  account: id,
  role: z.string(),
  scope: z.string(),
  version: z.number().int().positive(),
  active: z.boolean(),
  review_due: z.string(),
  last_active: z.string(),
  expires_at: z.string().nullable(),
  revoked_at: z.string().nullable(),
});
export const approval = z.object({
  id,
  target: id,
  role: z.string(),
  scope: z.string(),
  minutes: z.number(),
  version: z.number(),
  reference: z.string(),
  proposer: id,
  approver: id.nullable(),
  expires_at: z.string(),
});
// Only display fields from the redacted audit contract.
export const event = z.object({
  id: z.number().int().positive(),
  environment: z.string(),
  actor: id,
  role: z.string(),
  operation: z.string(),
  target: z.string(),
  reason: z.string(),
  request_id: z.string(),
  outcome: z.number(),
  high_impact: z.boolean(),
  occurred_at: z.string(),
  summary: z.string().optional(),
  approval: id.nullish(),
});
export const dashboard = z.object({
  as_of: z.string(),
  accounts: z.number(),
  artists: z.number(),
  songs: z.number(),
  institutions: z.number(),
  open_cases: z.number(),
  overdue: z.number(),
  pending_approvals: z.number(),
  recordings: z.number().int().nonnegative().optional(),
  chart_activations: z.number().int().nonnegative().optional(),
  chart_editions: z.number().int().nonnegative().optional(),
});
export const result = z.object({
  id,
  state: z.enum(["pending", "invited", "granted"]),
});
export type Grant = z.infer<typeof grant>;
export type Approval = z.infer<typeof approval>;
export type EventRow = z.infer<typeof event>;
export type Snapshot = z.infer<typeof dashboard>;
export type Operation = "propose" | "revoke" | "approve" | "accept";
export type Write = (
  op: Operation,
  ref: string,
  target: string,
  body?: Proposal,
) => Promise<void>;
export function endpoint(op: Operation, target: string) {
  if (op === "propose") return "grants";
  const key = id.parse(target);
  return op === "accept"
    ? "invitations/" + key + "/accept"
    : op === "approve"
      ? "approvals/" + key
      : "grants/" + key;
}
export function standing(g: Grant) {
  if (g.revoked_at) return "Revoked";
  if (g.expires_at && Date.parse(g.expires_at) <= Date.now()) return "Expired";
  if (!g.active || Date.parse(g.last_active) <= Date.now() - 30 * 86400000)
    return "Inactive";
  return "Active";
}
