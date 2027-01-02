"use client";
import Link from "next/link";
import { Bell } from "lucide-react";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { AccountError, currentAccount, request } from "../../services/account";
import { listen } from "../account/demo";
import type { Account, Saved } from "../account/model";
import { initialize } from "./sample";
import { counts, inbox, path, type Channel } from "./model";

export const changed = "cc-notices-change";
export function useOwner(sample: boolean, redirect = true) {
  const [owner, set] = useState<Account | Saved>();
  const [failed, fail] = useState(false);
  const router = useRouter();
  useEffect(() => {
    let active = true;
    function sync() {
      const profile = initialize();
      if (active) set(profile);
      if (!profile && redirect) router.replace("/sign-in");
    }
    if (sample) {
      sync();
      return listen(sync);
    }
    function denied() {
      set(undefined);
      if (redirect) router.replace("/account");
    }
    window.addEventListener("cc-notices-denied", denied);
    currentAccount()
      .then((profile) => {
        if (!active) return;
        if (profile) set(profile);
        else if (redirect) router.replace("/account");
      })
      .catch((e) => {
        if (!active) return;
        if (redirect && e instanceof AccountError && e.status === 401)
          router.replace("/sign-in");
        else fail(true);
      });
    return () => {
      active = false;
      window.removeEventListener("cc-notices-denied", denied);
    };
  }, [sample, redirect, router]);
  return { owner, failed };
}

type Snapshot = ReturnType<typeof counts.parse>;
type Listener = (value?: Snapshot) => void;

// Share a role's one-shot stream between the bell and the open inbox.
const feeds = new Map<Channel, ReturnType<typeof connect>>();
function connect(role: Channel) {
  const listeners = new Set<Listener>();
  let source: EventSource | undefined;
  let timer: number | undefined;
  let generation = 0;
  let latest: Snapshot | undefined;
  function stop() {
    generation++;
    source?.close();
    window.clearTimeout(timer);
  }
  function publish(value?: Snapshot) {
    latest = value;
    listeners.forEach((listener) => listener(value));
  }
  function start() {
    stop();
    if (document.hidden) return;
    const run = generation;
    function finish(value?: Snapshot) {
      if (run !== generation) return;
      stop();
      publish(value);
      timer = window.setTimeout(start, 15000);
    }
    async function fallback() {
      if (run !== generation) return;
      source?.close();
      window.clearTimeout(timer);
      try {
        finish(
          counts.parse(
            await request(
              path + "/unread-count?role=" + role,
              "GET",
              undefined,
              AbortSignal.timeout(10000),
            ),
          ),
        );
      } catch (error) {
        if (run !== generation) return;
        if (
          error instanceof AccountError &&
          [401, 403].includes(error.status)
        ) {
          stop();
          publish();
          window.dispatchEvent(new Event("cc-notices-denied"));
          return;
        }
        finish();
      }
    }
    try {
      source = new EventSource("/v1/" + path + "/events?role=" + role);
      source.addEventListener("counts", (event) => {
        try {
          finish(counts.parse(JSON.parse(event.data)));
        } catch {
          void fallback();
        }
      });
      source.onerror = fallback;
      timer = window.setTimeout(fallback, 10000);
    } catch {
      void fallback();
    }
  }
  document.addEventListener("visibilitychange", start);
  window.addEventListener("online", start);
  window.addEventListener(changed, start);
  start();
  return {
    subscribe(listener: Listener) {
      listeners.add(listener);
      listener(latest);
      return () => {
        listeners.delete(listener);
        if (listeners.size) return;
        stop();
        feeds.delete(role);
        document.removeEventListener("visibilitychange", start);
        window.removeEventListener("online", start);
        window.removeEventListener(changed, start);
      };
    },
  };
}
export function useCounts(role?: Channel) {
  const [count, set] = useState<Snapshot & { role: Channel }>();
  useEffect(() => {
    if (!role) return;
    const feed = feeds.get(role) ?? connect(role);
    feeds.set(role, feed);
    return feed.subscribe((value) => set(value && { role, ...value }));
  }, [role]);
  return count?.role === role ? count : undefined;
}
export function NotificationBell({ sample }: { sample: boolean }) {
  const { owner } = useOwner(sample, false);
  const remote = useCounts(sample ? undefined : owner?.role);
  const count =
    owner && "inboxes" in owner
      ? owner.inboxes?.[owner.role]?.filter((row) => !row.read_at).length
      : remote && remote.unread + remote.account_unread;
  return (
    <Link
      prefetch={false}
      href={inbox}
      className="noticeBell"
      aria-label={
        count ? "Notifications, " + count + " unread" : "Notifications"
      }
    >
      <Bell aria-hidden size={23} />
      {!!count && <b>{count > 99 ? "99+" : count}</b>}
    </Link>
  );
}
