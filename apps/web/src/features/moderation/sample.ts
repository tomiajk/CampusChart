import { getDemo, saveDemo } from "../account/demo";
import { sampleReceipt, type SampleReceipt } from "./model";
const guestKey = "cc.preview.guest-reports";
export function history(): SampleReceipt[] {
  const owner = getDemo();
  if (owner?.active) return owner.cases ?? [];
  try {
    return sampleReceipt
      .array()
      .parse(JSON.parse(localStorage.getItem(guestKey) ?? "[]"));
  } catch {
    return [];
  }
}
// Never persist narrative, contact details, evidence or a provider URL.
export function record(kind: string, target: string, category: string) {
  const previous = history();
  const existing = previous.find(
    (r) => r.kind === kind && r.target === target && r.category === category,
  );
  if (existing) return existing;
  const row = {
    id: crypto.randomUUID(),
    kind,
    target,
    category,
    created_at: new Date().toISOString(),
  };
  const rows = [row, ...previous];
  const owner = getDemo();
  if (owner?.active) saveDemo({ ...owner, cases: rows });
  else if (kind !== "appeal")
    localStorage.setItem(guestKey, JSON.stringify(rows));
  else throw Error();
  return row;
}
