"use client";
import { useSyncExternalStore } from "react";
import { saved, type Saved } from "./model";
const key = "cc.preview.account";
let fallback: Saved | undefined;
export function getDemo() {
  if (fallback) return fallback;
  try {
    return saved.safeParse(JSON.parse(localStorage.getItem(key) ?? "null"))
      .data;
  } catch {
    return undefined;
  }
}
export function saveDemo(value: Saved) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    fallback = undefined;
  } catch {
    fallback = value;
  }
  window.dispatchEvent(new Event(key));
}
export function listen(change: () => void) {
  window.addEventListener("storage", change);
  window.addEventListener(key, change);
  return () => {
    window.removeEventListener("storage", change);
    window.removeEventListener(key, change);
  };
}
export function useDemo(active: boolean) {
  return useSyncExternalStore(
    listen,
    () => active && !!getDemo()?.active,
    () => false,
  );
}
export function newCode() {
  return String(100000 + Math.floor(Math.random() * 900000));
}
export function deletePreview() {
  localStorage.removeItem(key);
  fallback = undefined;
  window.dispatchEvent(new Event(key));
}
