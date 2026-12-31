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
  fetchMock.mock.mockImplementation(async () => {
    throw Error("offline");
  });
  assert.equal((await ready()).status, 503);
  assert.equal((await proxy(request)).status, 503);
});

test("interactive proxy rejects cross-site writes and limits cookies", async (t) => {
  const previous = {
    api: process.env.CC_API_ORIGIN,
    web: process.env.CC_WEB_ORIGIN,
  };
  t.after(() => {
    for (const [key, value] of Object.entries({
      CC_API_ORIGIN: previous.api,
      CC_WEB_ORIGIN: previous.web,
    })) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });
  process.env.CC_WEB_ORIGIN = "https://web.invalid";
  process.env.CC_API_ORIGIN = "https://api.invalid";
  const send = (origin: string, marker: string) =>
    proxy(
      new Request("https://web.invalid/v1/auth/demo", {
        method: "POST",
        headers: {
          origin,
          "X-CC-Request": marker,
          cookie: "other=secret; __Host-cc-access=test",
        },
      }),
    );
  const mock = t.mock.method(globalThis, "fetch", async () => {
    const result = new Response(null, { status: 204 });
    result.headers.append(
      "set-cookie",
      "__Host-cc-refresh=test; Secure; HttpOnly; Path=/",
    );
    result.headers.append("set-cookie", "other=unwanted");
    return result;
  });
  assert.equal((await send("https://other.invalid", "1")).status, 403);
  assert.equal((await send("https://web.invalid", "")).status, 403);
  assert.equal(mock.mock.calls.length, 0);
  const response = await send("https://web.invalid", "1");
  assert.equal(response.status, 204);
  assert.deepEqual(response.headers.getSetCookie(), [
    "__Host-cc-refresh=test; Secure; HttpOnly; Path=/",
  ]);
  const headers = new Headers(mock.mock.calls[0].arguments[1]?.headers);
  assert.equal(headers.get("cookie"), "__Host-cc-access=test");
});
