// Retire installed readers even when an old client requests an update.
self.addEventListener("install", (event) =>
  event.waitUntil(self.skipWaiting()),
);
self.addEventListener("activate", (event) =>
  event.waitUntil(
    (async () => {
      for (const name of await caches.keys()) {
        if (name.startsWith("campuscharts-reader-")) await caches.delete(name);
      }
      await self.registration.unregister();
    })(),
  ),
);
