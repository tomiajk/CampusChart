import assert from "node:assert/strict";
import test from "node:test";
import { GET as proxy } from "../src/app/v1/[...path]/route";
import { GET as ready } from "../src/app/health/ready/route";

test("staging reads stay anonymous and fail closed when disconnected", async (t) => {
  const original = process.env.CC_API_ORIGIN;
  t.after(() => {
    if (original === undefined) delete process.env.CC_API_ORIGIN;
    else process.env.CC_API_ORIGIN = original;
  });
  const request = new Request("https://web.invalid/v1/charts?offset=1", {
    headers: { cookie: "session=test", authorization: "Bearer test" },
  });
  delete process.env.CC_API_ORIGIN;
  assert.equal((await proxy(request)).status, 404);
  assert.equal((await ready()).status, 503);
  process.env.CC_API_ORIGIN = "https://api.invalid";
  const fetchMock = t.mock.method(globalThis, "fetch", async () =>
    Response.json({ items: [] }, { headers: { "set-cookie": "bad=test" } }),
  );
  const response = await proxy(request);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("set-cookie"), null);
  const [target, options] = fetchMock.mock.calls[0].arguments;
  assert.equal(String(target), "https://api.invalid/v1/charts?offset=1");
  assert.equal(options?.headers, undefined);
  assert.equal(options?.redirect, "error");
  assert.equal((await ready()).status, 204);
  fetchMock.mock.mockImplementation(async () => { throw Error("offline"); });
  assert.equal((await ready()).status, 503);
  assert.equal((await proxy(request)).status, 503);
});
