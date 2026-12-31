"use client";
import Link from "next/link";
import { chartUrl } from "../charts/selection";
import { label } from "../campuses/sample";
import { useState } from "react";
import {
  ThumbsUp,
  ThumbsDown,
  Bookmark,
  Plus,
  Check,
  Star,
} from "lucide-react";
import { campus, listeners } from "./fixtures";
import { useActions } from "../discovery/library";
import { history } from "../charts/history";

export function Actions({
  tile,
  track,
}: {
  tile: number;
  track: number | null;
}) {
  const { state, toggle } = useActions(tile, track);
  return (
    <>
      <div className="actions">
        {track === null && (
          <button
            aria-pressed={state.follow}
            onClick={() => toggle({ follow: !state.follow })}
          >
            {state.follow ? <Check /> : <Plus />}
            {state.follow ? "Following" : "Follow"}
          </button>
        )}
        {[1, -1].map((v) => (
          <button
            key={v}
            aria-pressed={state.vote === v}
            onClick={() => toggle({ vote: state.vote === v ? 0 : v })}
          >
            {v === 1 ? (
              <>
                <ThumbsUp />
                Like
              </>
            ) : (
              <>
                <ThumbsDown />
                Dislike
              </>
            )}
          </button>
        ))}
        <button
          aria-pressed={state.saved}
          onClick={() => toggle({ saved: !state.saved })}
        >
          {track === null ? <Star /> : <Bookmark />}
          {track === null
            ? state.saved
              ? "Favourited"
              : "Favourite"
            : state.saved
              ? "Saved"
              : "Save"}
        </button>
      </div>
      {track === null && (
        <small>
          {(listeners[tile] + Number(state.follow)).toLocaleString("en")}{" "}
          followers
        </small>
      )}
    </>
  );
}

export function History({
  initialLocal = false,
  initialPeriod = 0,
  initialOffset = 0,
  tile,
  track,
}: {
  tile: number;
  track: number | null;
  initialLocal?: boolean;
  initialPeriod?: number;
  initialOffset?: number;
}) {
  const [period, setPeriod] = useState(initialPeriod);
  const [local, setLocal] = useState(initialLocal);
  const ranks = history(tile, track, period, local);

  const [selected, pick] = useState(initialOffset);
  const placed = ranks.slice(selected).filter(Boolean);
  const national = history(tile, track, period);
  const localRanks = history(tile, track, period, true);
  const unit = ["week", "month", "year"][period];
  return (
    <section>
      <h2>Chart history</h2>
      <div className="switches">
        {["Weekly", "Monthly", "Yearly"].map((s, i) => (
          <button
            key={s}
            aria-pressed={period === i}
            onClick={() => {
              setPeriod(i);
              pick(0);
            }}
          >
            {s}
          </button>
        ))}
      </div>
      <div className="switches">
        {["Nationwide", campus(tile)].map((s, i) => (
          <button
            key={s}
            aria-pressed={local === !!i}
            onClick={() => setLocal(!!i)}
          >
            {s}
          </button>
        ))}
      </div>
      <div className="plot">
        {ranks.map((r, n) => (
          <button
            key={n}
            aria-label={
              n + " " + unit + "s ago, " + (r ? "rank " + r : "off chart")
            }
            aria-pressed={n === selected}
            onClick={() => pick(n)}
            style={{ height: r ? 110 - r * 10 + "%" : "6%" }}
          >
            {r || "–"}
          </button>
        ))}
      </div>
      <p aria-live="polite">
        {selected
          ? selected + " " + unit + (selected === 1 ? "" : "s") + " ago"
          : "This " + unit}{" "}
        · {ranks[selected] ? "#" + ranks[selected] : "Off chart"}
      </p>
      <div className="facts">
        <b>Peak {placed.length ? "#" + Math.min(...placed) : "—"}</b>
        <b>Appearances {placed.length}</b>
      </div>
      <p>
        {label(period, selected)} · {placed.filter((r) => r === 1).length} at #1
        through this edition
      </p>
      <details className="compare">
        <summary>Compare all editions</summary>
        <div>
          <b>Edition</b>
          <b>National</b>
          <b>{campus(tile)}</b>
        </div>
        {national.map((rank, n) => (
          <button key={n} aria-pressed={n === selected} onClick={() => pick(n)}>
            <span>{label(period, n)}</span>
            <span>{rank || "—"}</span>
            <span>{localRanks[n] || "—"}</span>
          </button>
        ))}
      </details>
      <Link
        className="related"
        href={chartUrl({
          song: track !== null,
          period,
          offset: selected,
          school: local ? campus(tile) : "",
        })}
      >
        View this chart ↗
      </Link>
    </section>
  );
}
