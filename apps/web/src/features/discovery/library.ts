"use client";
import { useSyncExternalStore } from "react";

type ActionState = { follow: boolean; vote: number; saved: boolean };
const empty = { follow: false, vote: 0, saved: false };
// Keep the existing detail-page keys. The in-memory copy also serves tabs with storage blocked.
const memory = new Map<string, string>();
const changed = "cc-preview-change";
function subscribe(refresh: () => void) {
  window.addEventListener(changed, refresh);
  window.addEventListener("storage", refresh);
  return () => {
    window.removeEventListener(changed, refresh);
    window.removeEventListener("storage", refresh);
  };
}
function read(key: string) {
  if (memory.has(key)) return memory.get(key)!;
  try {
    return localStorage.getItem(key) ?? "";
  } catch {
    return memory.get(key) ?? "";
  }
}
function parse(raw: string): ActionState {
  try {
    const data = JSON.parse(raw);
    return {
      follow: data.follow === true,
      vote: [1, -1].includes(data.vote) ? data.vote : 0,
      saved: data.saved === true,
    };
  } catch {
    return empty;
  }
}
const artistKey = (tile: number) => "cc.preview." + tile + ".artist";
export function followSamples(tiles: string[]) {
  for (const tile of tiles) write(artistKey(Number(tile)), { follow: true });
}
function write(key: string, change: Partial<ActionState>) {
  const raw = JSON.stringify({ ...parse(read(key)), ...change });
  try {
    localStorage.setItem(key, raw);
    memory.delete(key);
  } catch {
    memory.set(key, raw);
  }
  window.dispatchEvent(new Event(changed));
}
export function useActions(tile: number, track: number | null) {
  const key =
    track === null ? artistKey(tile) : "cc.preview." + tile + "." + track;
  const state = parse(
    useSyncExternalStore(
      subscribe,
      () => read(key),
      () => "",
    ),
  );
  function toggle(change: Partial<ActionState>) {
    write(key, change);
  }
  return { state, toggle };
}
export function useFollowed(count: number) {
  return useSyncExternalStore(
    subscribe,
    () =>
      Array.from({ length: count }, (_, i) =>
        parse(read(artistKey(i))).follow ? "1" : "0",
      ).join(""),
    () => "",
  );
}
export function useCollection(keys: string[]) {
  return useSyncExternalStore(
    subscribe,
    () =>
      keys
        .map((k) => {
          const s = parse(read("cc.preview." + k));
          return (
            Number(s.saved) + 2 * Number(s.vote === 1) + 4 * Number(s.follow)
          );
        })
        .join(""),
    () => "",
  );
}
export function followingSample(tile: number) {
  return parse(read(artistKey(tile))).follow;
}
