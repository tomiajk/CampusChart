"use client";
import { useEffect, useState, useRef } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  SlidersHorizontal,
  Mail,
  MailOpen,
  CheckCheck,
  ChartNoAxesColumn,
  Music2,
  Trophy,
  MapPin,
  ShieldCheck,
  Disc3,
  TrendingUp,
  UserRound,
} from "lucide-react";
import { request } from "../../services/account";
import { saveDemo } from "../account/demo";
import type { Account, Saved } from "../account/model";
import { changed, useCounts, useOwner } from "./bell";
import { initialize } from "./sample";
import {
  topics,
  preferences,
  groupRows,
  page,
  path,
  destination,
  readThrough,
  type Channel,
  type Item,
} from "./model";

const icons: Partial<Record<Item["topic"], typeof Mail>> = {
  charts: ChartNoAxesColumn,
  campus: MapPin,
  awards: Trophy,
  leaders: Trophy,
  rank: TrendingUp,
  student: ShieldCheck,
  releases: Music2,
  submissions: Disc3,
  security: ShieldCheck,
};
export function Inbox({ sample }: { sample: boolean }) {
  const { owner, failed } = useOwner(sample);
  const [account, choose] = useState(false);
  if (failed) return <p role="alert">Account unavailable.</p>;
  if (!owner) return <p role="status">Loading account…</p>;
  const role = account ? "account" : owner.role;
  return (
    <List
      key={role}
      owner={owner}
      role={role}
      sample={sample}
      switchInbox={() => choose(!account)}
    />
  );
}
function List({
  owner,
  role,
  sample,
  switchInbox,
}: {
  owner: Account | Saved;
  role: Channel;
  sample: boolean;
  switchInbox: () => void;
}) {
  const router = useRouter();
  const [unread, filter] = useState(false);
  const [busy, wait] = useState(false);
  const [error, warn] = useState("");
  const [feedback, say] = useState("");
  const [loading, pending] = useState(!sample);
  const [cursor, more] = useState("");
  const [reload, refresh] = useState(0);
  const [remote, set] = useState<Item[]>([]);
  const [next, advance] = useState("");
  const [through, cutoff] = useState("");
  const total = useCounts(sample ? undefined : role);
  const local = "inboxes" in owner ? (owner.inboxes?.[owner.role] ?? []) : [];
  const list = sample ? local.filter((row) => !unread || !row.read_at) : remote;
  const count = sample
    ? local.filter((row) => !row.read_at).length
    : total?.unread;
  const groups = groupRows(list);
  useEffect(() => {
    if (sample) return;
    const controller = new AbortController();
    pending(true);
    const params = new URLSearchParams({ role, unread: String(unread) });
    if (cursor) params.set("cursor", cursor);
    request(
      path + "?" + params,
      "GET",
      undefined,
      AbortSignal.any([controller.signal, AbortSignal.timeout(12000)]),
    )
      .then((data) => {
        if (controller.signal.aborted) return;
        const result = page.parse(data);
        if (result.items.some((item) => item.role !== role)) throw Error();
        // Older pages can have a later high-water mark. Only the first page defines the read-all boundary.
        if (!cursor) cutoff(result.through);
        set((old) =>
          cursor
            ? [
                ...old,
                ...result.items.filter((i) => !old.some((j) => j.id === i.id)),
              ]
            : result.items,
        );
        advance(result.next_cursor);
      })
      .catch(() => {
        if (!controller.signal.aborted)
          warn("Could not load notifications. Please try again.");
      })
      .finally(() => {
        if (!controller.signal.aborted) pending(false);
      });
    return () => controller.abort();
  }, [role, cursor, unread, reload, sample]);
  const previous = useRef<number | undefined>(undefined);
  useEffect(() => {
    if (busy || sample) return;
    const prior = previous.current;
    if (!total) return;
    previous.current = total.unread;
    if (prior === undefined) return;
    if (prior !== total.unread) reset();
    // A new arrival and a read can cancel out. Replace the first page
    // without discarding older pages the reader explicitly loaded.
    else if (!cursor) refresh((n) => n + 1);
  }, [total, busy, sample, cursor]);
  function reset() {
    if (!sample) pending(true);
    more("");
    advance("");
    cutoff("");
    set([]);
    refresh((n) => n + 1);
  }
  function view(value: boolean) {
    if (unread === value) return;
    warn("");
    say("");
    filter(value);
    reset();
  }
  async function act(action: "open" | "toggle" | "all", item?: Item) {
    if (busy || loading) return;
    wait(true);
    warn("");
    say("");
    try {
      let href: string | null = null;
      if (sample) {
        const saved = initialize();
        if (!saved || saved.role !== role) throw Error();
        const rows = saved.inboxes?.[role] ?? [];
        const current = rows.find((row) => row.id === item?.id);
        if (action === "open") href = current?.href ?? null;
        const updated =
          action === "all"
            ? readThrough(rows, local[0]?.id ?? "0")
            : rows.map((row) =>
                row.id === item?.id
                  ? {
                      ...row,
                      read_at:
                        action === "toggle" && item.read_at
                          ? null
                          : new Date().toISOString(),
                    }
                  : row,
              );
        saveDemo({ ...saved, inboxes: { ...saved.inboxes, [role]: updated } });
      } else {
        if (action === "all")
          await request(path + "/read-all", "POST", { role, through });
        else if (item) {
          const url = path + "/" + item.id;
          if (action === "open")
            href = destination(
              await request(url + "/open?role=" + role, "POST"),
              owner.artistId,
            );
          else await request(url, "PATCH", { role, read: !item.read_at });
        }
        previous.current = undefined;
        window.dispatchEvent(new Event(changed));
        if (action === "all") reset();
        else if (item) {
          const read = action === "open" || !item.read_at;
          set((old) =>
            old
              .map((row) =>
                row.id === item.id
                  ? { ...row, read_at: read ? new Date().toISOString() : null }
                  : row,
              )
              .filter((row) => !unread || !row.read_at),
          );
        }
      }
      if (action === "open") {
        if (href) router.push(href);
        else say("This item is no longer available in the web app.");
      }
    } catch {
      warn("Could not update notifications. Try again.");
    } finally {
      wait(false);
    }
  }
  const title =
    role === "account" ? "Account" : role === "artist" ? "Artist" : "Fan";
  const disabled = busy || loading;
  function message(row: Item, today: boolean) {
    const Icon = icons[row.topic] ?? UserRound;
    const label = row.read_at ? "Mark as unread" : "Mark as read";
    return (
      <div key={row.id} className={"notice" + (!row.read_at ? " fresh" : "")}>
        <button
          disabled={disabled}
          className="noticeOpen"
          onClick={() => act("open", row)}
        >
          <span
            className="noticeIcon"
            data-topic={
              row.topic === "awards"
                ? "medals"
                : row.topic === "submissions"
                  ? "review"
                  : row.topic
            }
          >
            <Icon aria-hidden />
          </span>
          <span className="noticeCopy">
            <strong>{row.title}</strong>
            <span>
              {row.body}
              {row.position != null ? " · #" + row.position : ""}
              {row.gain != null
                ? " · " + (row.gain > 0 ? "+" : "") + row.gain
                : ""}
              {row.corrected ? " · Corrected" : ""}
            </span>
            <small>
              {!sample && row.topic === "charts"
                ? "Charts"
                : topics[row.topic][0]}
              <time dateTime={row.created_at}>
                {new Date(row.created_at).toLocaleString("en-GB", {
                  ...(today ? {} : { month: "short", day: "numeric" }),
                  hour: "2-digit",
                  minute: "2-digit",
                })}
              </time>
            </small>
          </span>
        </button>
        <button
          disabled={disabled}
          className="readDot"
          title={label}
          aria-label={label + " · " + row.title}
          onClick={() => act("toggle", row)}
        >
          {row.read_at ? <MailOpen /> : <Mail />}
        </button>
      </div>
    );
  }
  return (
    <div className="inbox">
      <div className="inboxHead">
        <Link href="/account" aria-label="Back to account">
          <ArrowLeft />
        </Link>
        <div>
          <h1>Notifications</h1>
          <p>
            {title} · {sample ? "Sample notifications" : "Inbox"}
          </p>
        </div>
        <Link href={preferences} aria-label="Notification preferences">
          <SlidersHorizontal />
        </Link>
      </div>
      {!sample && (
        <button className="switchInbox" disabled={busy} onClick={switchInbox}>
          {role === "account"
            ? "Back to " + owner.role + " inbox"
            : "Account alerts" +
              (total?.account_unread ? " · " + total.account_unread : "")}
        </button>
      )}
      <div className="inboxTabs">
        <button
          disabled={busy}
          aria-pressed={!unread}
          onClick={() => view(false)}
        >
          All
        </button>
        <button
          disabled={busy}
          aria-pressed={unread}
          onClick={() => view(true)}
        >
          Unread {count !== undefined && <b>{count}</b>}
        </button>
        <button
          className="markAll"
          disabled={
            disabled ||
            (!count && !list.some((i) => !i.read_at)) ||
            (!sample && !through)
          }
          onClick={() => act("all")}
        >
          <CheckCheck />
          Mark all as read
        </button>
      </div>
      {error && (
        <p role="alert">
          {error}{" "}
          <button
            className="dashButton"
            onClick={() => {
              warn("");
              reset();
            }}
          >
            Reload
          </button>
        </p>
      )}
      {feedback && <p role="status">{feedback}</p>}
      {Array.from(groups, ([day, items]) => (
        <div key={day}>
          <h3>{day}</h3>
          <div className="noticeList">
            {Array.from(items, ([key, rows]) => (
              <div key={key} className="noticeGroup">
                {rows.map((row) => message(row, day === "Today"))}
              </div>
            ))}
          </div>
        </div>
      ))}
      {loading ? (
        <p role="status">Loading notifications…</p>
      ) : next ? (
        <button className="dashButton" onClick={() => more(next)}>
          Load older notifications
        </button>
      ) : (
        !error &&
        !list.length && (
          <div className="caughtUp">
            <Mail />
            <h2>You’re all caught up</h2>
            <p>
              {unread ? "No unread notifications." : "No notifications yet."}
            </p>
            {unread && (
              <button className="dashButton" onClick={() => view(false)}>
                View all
              </button>
            )}
          </div>
        )
      )}
      {!sample && (
        <button
          className="dashButton"
          disabled={disabled}
          onClick={() => {
            warn("");
            reset();
            window.dispatchEvent(new Event(changed));
          }}
        >
          Refresh inbox
        </button>
      )}
    </div>
  );
}
