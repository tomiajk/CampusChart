"use client";
import { Scene } from "../components/scene";
export default function ErrorPage({ reset }: { reset: () => void }) {
  return <Scene kind="error" title="Page unavailable"
    action={<button onClick={reset}>Try again</button>}>
    We couldn’t load this page. Check your connection and try again.
  </Scene>;
}
