import { z } from "zod";

export const sampleReceipt = z.object({
  id: z.uuid(),
  target: z.string(),
  category: z.string(),
  kind: z.string(),
  created_at: z.string(),
});
export type SampleReceipt = z.infer<typeof sampleReceipt>;
export const receipt = z.object({
  id: z.uuid(),
  state: z.enum(["received", "appealed"]),
});
const info = z.object({
  id: z.uuid(),
  version: z.number().int().positive(),
  due: z.string(),
});
export const historySchema = z.object({
  requests: z.array(
    info.extend({ category: z.string(), kind: z.string(), target: z.string() }),
  ),
  items: z.array(
    z.object({
      id: z.uuid(),
      kind: z.string(),
      category: z.string(),
      target: z.string(),
      action: z.string(),
      state: z.string(),
      issued: z.string(),
      restricted: z.boolean(),
      appeal_until: z.string().nullable(),
    }),
  ),
});
const status = z.object({
  id: z.uuid(),
  state: z.string(),
  created_at: z.string(),
});
export const reportStatus = status.extend({
  category: z.string(),
  request: info.nullable(),
});
export const appealStatus = status.extend({ outcome: z.string().nullable() });

export const issues = {
  primary: "Wrong primary artist",
  featured: "Missing featured artist",
  link: "Wrong song link",
  rights: "Ownership dispute",
  impersonation: "Impersonation",
  affiliation: "Wrong campus",
  artwork: "Artwork",
  metadata: "Incorrect details",
  duplicate: "Duplicate song",
  explicit: "Explicit content",
  spam: "Spam",
  scam: "Scam",
  manipulation: "Chart manipulation",
  privacy: "Privacy",
  threats: "Threats",
  harassment: "Harassment",
  hate: "Hate",
  compromise: "Account compromise",
  other: "Other",
};
export type Issue = keyof typeof issues;
export type Kind = "artist" | "song" | "link";
const safety: Issue[] = [
  "privacy",
  "threats",
  "harassment",
  "hate",
  "compromise",
];
export function options(kind: Kind, guest: boolean): Issue[] {
  if (guest) return ["rights", ...safety];
  const specific: Issue[] =
    kind === "artist"
      ? ["impersonation", "affiliation"]
      : kind === "song"
        ? ["primary", "featured", "link", "artwork", "duplicate", "explicit"]
        : ["link"];
  return [
    ...specific,
    "rights",
    "metadata",
    "spam",
    "scam",
    "manipulation",
    ...safety,
    "other",
  ];
}
export function correction(issue: Issue) {
  return ["primary", "featured", "link"].includes(issue);
}
export function field(data: FormData, key: string) {
  const text = String(data.get(key) ?? "").trim();
  if (!text) throw Error();
  return text;
}
export function statement(data: FormData) {
  const reference = String(data.get("reference") ?? "").trim();
  return {
    explanation: field(data, "explanation"),
    ...(reference ? { reference } : {}),
  };
}
export function complaint(
  data: FormData,
  kind: Kind,
  target: string,
  issue: Issue,
  guest: boolean,
) {
  if (!options(kind, guest).includes(issue)) throw Error();
  const credit = issue === "primary" || issue === "featured";
  const category = credit ? "credits" : issue;
  const body = statement(data);
  if (credit) body.explanation = issues[issue] + " · " + body.explanation;
  if (issue === "rights" && !data.has("declaration")) throw Error();
  return {
    ...body,
    category,
    target,
    kind: guest
      ? "location"
      : credit
        ? "credit"
        : issue === "artwork"
          ? "artwork"
          : issue === "affiliation"
            ? "institution"
            : kind,
    ...(issue === "rights"
      ? {
          contact: field(data, "contact"),
          rights: {
            authority: field(data, "authority"),
            work: field(data, "work"),
            basis: field(data, "basis"),
            remedy: field(data, "remedy"),
            declaration: true,
          },
        }
      : {}),
  };
}
