import assert from "node:assert/strict";
import test from "node:test";
import { AccountError, request } from "../src/services/account";

test("API errors expose only a valid server request ID", async (t) => {
  const id = "0123456789abcdef".repeat(2);
  for (const value of [id, "private details", ""]) {
    const stub = t.mock.method(globalThis, "fetch", async () =>
      Response.json(
        { request_id: "private details", code: "private details" },
        {
          status: 403,
          headers: value ? { "X-Request-ID": value } : {},
        },
      ),
    );
    await assert.rejects(request("reports/guest", "POST", {}), (error) => {
      assert.ok(error instanceof AccountError);
      assert.equal(error.status, 403);
      assert.equal(error.requestId, value === id ? id : undefined);
      assert.doesNotMatch(error.message, /private details/);
      return true;
    });
    stub.mock.restore();
  }
});
