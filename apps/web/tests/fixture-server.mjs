import { createServer } from "node:http";

// Browser tests supply their own API responses with Playwright. Server-side
// reads do not use those interceptors. Do not proxy them back into Next.
export function fixtureServer(handler) {
  return createServer((request, response) => {
    if (request.url?.startsWith("/v1/")) {
      response.writeHead(404, { "Content-Type": "application/json" });
      response.end("{}");
      return;
    }
    return handler(request, response);
  });
}
