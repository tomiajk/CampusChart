// Bump this version when replacing the reader. An update waits for open
// clients to close before removing the previous version.
const prefix = "campuscharts-reader-";
const version = prefix + "v1";
const reader = "/offline.html";

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(version).then(async (cache) => {
      const response = await fetch(reader, {
        credentials: "omit",
        redirect: "error",
        cache: "reload",
      });
      if (
        !response.ok ||
        !response.headers.get("content-type")?.includes("text/html")
      )
        throw Error("Offline reader unavailable");
      await cache.put(reader, response);
    }),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys())
        if (key.startsWith(prefix) && key !== version) await caches.delete(key);
      await self.clients.claim();
    })(),
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET" || request.mode !== "navigate") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (
    url.pathname !== "/" &&
    url.pathname !== reader &&
    !/^\/editions\/[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}\/?$/i.test(
      url.pathname,
    )
  )
    return;

  // Never store Next HTML, RSC payloads or API responses. HTTP errors
  // including withdrawn editions remain authoritative when online.
  event.respondWith(
    fetch(request).catch(async () => {
      const cache = await caches.open(version);
      return (await cache.match(reader)) ?? Response.error();
    }),
  );
});
