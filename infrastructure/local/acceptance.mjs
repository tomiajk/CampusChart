import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

// Consume only disposable runs. Output contract IDs and status codes, never
// request bodies, account identifiers, redirects or actual URL parameters.
const spec = readFileSync(new URL("../../contracts/openapi.yaml", import.meta.url), "utf8");
const operations = new Map();
let path, method;
for (const line of spec.split(/\r?\n/)) {
  const route = /^  (\/[^:]+):$/.exec(line);
  if (route) path = route[1];
  const verb = /^    (get|post|put|patch|delete|head|options):$/.exec(line);
  if (verb) method = verb[1].toUpperCase();
  const operation = /^      operationId: ([\w-]+)$/.exec(line);
  if (!operation) continue;
  const key = method + " " + path;
  assert.ok(path && method && !operations.has(key), key);
  operations.set(key, { id: operation[1], codes: new Set() });
  method = undefined;
}
assert.equal(operations.size, spec.match(/operationId:/g).length);
assert.equal(new Set([...operations.values()].map((row) => row.id)).size, operations.size);
const folder = process.argv[2];
assert.ok(folder, "Pass the directory of disposable run logs");
const runs = {
  bootstrap: "Backup replay denial, final owner protection and staff recovery isolation passed",
  qualification: "Browser integration passed",
  verified: "Media cancellation, expiry, retention and erasure passed",
  lifecycle: "Deletion, device revocation, grace period, fresh login, restoration and history passed",
};
for (const [name, marker] of Object.entries(runs)) {
  const lines = readFileSync(join(folder, name + ".log"), "utf8").split(/\r?\n/);
  assert.ok(lines.includes(marker), "Incomplete " + name);
  let observed = false;
  for (const line of lines) {
    if (!line.startsWith("{")) continue;
    const e = JSON.parse(line);
    if (e.msg !== "http request") continue;
    const operation = operations.get(e.method + " " + e.route);
    if (operation && Number.isInteger(e.status)) {
      operation.codes.add(e.status);
      observed = true;
    }
  }
  assert.ok(observed, "No contract requests in " + name);
}
const rows = [...operations.values()];
const success = ({ codes }) => [...codes].some((n) => n >= 200 && n < 400);
const missing = rows.filter((row) => !row.codes.size);
const errors = rows.filter((row) => row.codes.size && !success(row));
console.log(rows.length, "operations,", rows.filter(success).length, "successful");
for (const [label, group] of [["Error-only", errors], ["Unobserved", missing]])
  console.log(label, group.length, group.map((row) => row.id).join(", "));
for (const { id, codes } of rows)
  assert.ok(![...codes].some((n) => n >= 500), id + " returned a server error");
