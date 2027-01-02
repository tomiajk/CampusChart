"use client";
import { useEffect } from "react";

// Existing installations may still have the retired chart reader.
export function LiveCharts() {
  useEffect(() => {
    try {
      localStorage.removeItem("cc.offline.charts.v1");
    } catch {
      /* Storage disabled */
    }
    if ("caches" in window)
      void caches
        .keys()
        .then((keys) =>
          Promise.all(
            keys
              .filter((k) => k.startsWith("campuscharts-reader-"))
              .map((k) => caches.delete(k)),
          ),
        )
        .catch(() => {});
    if ("serviceWorker" in navigator)
      void navigator.serviceWorker
        .getRegistration("/")
        .then((reg) => {
          if (reg?.active?.scriptURL === location.origin + "/sw.js")
            return reg.unregister();
        })
        .catch(() => {});
  }, []);
  return null;
}
