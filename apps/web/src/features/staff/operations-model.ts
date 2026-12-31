import { z } from "zod";
const count = z.number().int().nonnegative();
const serial = z.number().int().positive();
const date = z.iso.datetime({ offset: true });
const state = z.enum(["open", "contained", "restored", "closed"]);
export const next = {
  open: "contained",
  contained: "restored",
  restored: "closed",
  closed: null,
} as const;
export const snapshot = z.object({
  as_of: date,
  environment: z.string(),
  enabled: z.array(z.string()),
  configuration_history: z.array(
    z.object({ observed_at: date, enabled: z.string().array() }),
  ),
  heartbeat: z.object({ observed_at: date, healthy: z.boolean() }).nullable(),
  queued_mail: count,
  failed_mail: count,
  oldest_delivery: date.nullable(),
  security_alerts: count,
  incidents: count,
  providers: z.record(z.string(), count),
  expired_leases: z.array(
    z.object({ notice: serial, attempts: serial.max(5) }),
  ),
});
export const alerts = z.object({
  items: z
    .array(z.object({ id: serial, kind: z.string(), created_at: date }))
    .max(50),
});
export const updated = z.object({ id: z.uuid(), state, version: serial });
export const incidents = z.object({
  items: z
    .array(
      updated.extend({
        owner: z.uuid(),
        severity: serial.max(4),
        created_at: date,
        timeline: z
          .array(
            z.object({
              actor: z.uuid(),
              reference: z.string(),
              occurred_at: date,
              state,
              version: serial,
            }),
          )
          .nullable(),
      }),
    )
    .max(50),
});
export type Incident = z.infer<typeof incidents>["items"][number];
export type Snapshot = z.infer<typeof snapshot>;
export type Alert = z.infer<typeof alerts>["items"][number];
export type View = "Operations" | "Security alerts" | "Incidents";
export const paths: Record<View, string> = {
  Operations: "operations",
  "Security alerts": "operations/alerts",
  Incidents: "incidents",
};
export type Change =
  | { type: "review"; id: number }
  | { type: "retry"; notice: number; attempts: number }
  | { type: "open"; severity: number }
  | { type: "advance"; row: Incident };
export function command(c: Change) {
  switch (c.type) {
    case "review":
      return {
        method: "POST",
        path: "operations/alerts/" + serial.parse(c.id) + "/review",
        body: undefined,
      };
    case "retry":
      return {
        method: "POST",
        path: "operations/mail/" + serial.parse(c.notice) + "/retry",
        body: { attempt: serial.max(5).parse(c.attempts) },
      };
    case "open":
      return {
        method: "POST",
        path: "incidents",
        body: {
          state: "open",
          severity: serial.max(4).parse(c.severity),
          version: 0,
        },
      };
    case "advance": {
      const target = next[c.row.state];
      if (!target) throw Error();
      return {
        method: "PATCH",
        path: "incidents/" + z.uuid().parse(c.row.id),
        body: { state: target, version: serial.parse(c.row.version) },
      };
    }
  }
}
export const queued = z.object({ id: z.uuid(), state: z.literal("queued") });
