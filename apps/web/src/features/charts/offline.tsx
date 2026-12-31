"use client";

import { useEffect, useState } from "react";
import { movement, points, type Entry } from "../../lib/charts";

export function RegisterWorker() {
  const [offline, setOffline] = useState(false);
  const [unavailable, setUnavailable] = useState(false);
  useEffect(() => {
    if (process.env.NODE_ENV !== "production") return;
    async function register() {
      try {
        const worker = await navigator.serviceWorker.register("/sw.js", {
          updateViaCache: "none",
        });
        const installing = worker.installing;
        if (!worker.active && installing)
          installing.addEventListener("statechange", () => {
            if (installing.state === "redundant" && !worker.active)
              setUnavailable(true);
          });
      } catch {
        setUnavailable(true);
      }
    }
    const update = () => setOffline(!navigator.onLine);
    update();
    void register();
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);
  if (!offline && !unavailable) return null;
  return (
    <div role="status" className="wrap text-center">
      {unavailable ? (
        "Offline access is unavailable in this browser."
      ) : (
        <a
          href="/offline.html"
          className="inline-flex min-h-11 items-center font-bold underline"
        >
          You’re offline · View saved charts
        </a>
      )}
    </div>
  );
}

const key = "cc.offline.charts.v1";
type Snapshot = { path: string; title: string; entries: Entry[] };

export function OfflineCharts({ snapshot }: { snapshot?: Snapshot }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!snapshot || !snapshot.entries.length) return;
    try {
      let previous;
      try {
        previous = JSON.parse(localStorage.getItem(key) ?? "[]");
      } catch {
        previous = [];
      }
      // Keep a bounded display projection, never the response, raw URL query,
      // profile object or any account-specific state.
      const now = Date.now();
      const item = {
        path: snapshot.path,
        title: snapshot.title,
        saved: now,
        rows: snapshot.entries
          .slice(0, 100)
          .map((row) => [
            String(row.position),
            movement(row),
            row.name?.slice(0, 180) || "Unavailable",
            points(row.units),
          ]),
      };
      const recent = Array.isArray(previous)
        ? previous
            .filter(
              (old) =>
                old &&
                old.path !== item.path &&
                old.saved > now - 7 * 86400000 &&
                old.saved <= now,
            )
            .slice(0, 4)
        : [];
      localStorage.setItem(key, JSON.stringify([item, ...recent]));
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, [snapshot]);
  return (
    <p className="text-center">
      <a
        className="inline-flex items-center min-h-11 font-bold underline"
        href="/offline.html"
      >
        Offline charts
      </a>
      <small>
        {failed
          ? "Storage unavailable. This chart could not be saved."
          : "Up to five recent charts on this device for seven days."}
      </small>
    </p>
  );
}
