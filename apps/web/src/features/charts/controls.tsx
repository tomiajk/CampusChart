"use client";
import { useRef, useState } from "react";
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  SlidersHorizontal,
  X,
} from "lucide-react";
import { periods } from "../campuses/model";
import { fold } from "../discovery/catalogue";

export function Filters({
  school,
  period,
  options,
  apply,
  dates,
  all = false,
}: {
  school: string;
  period: number;
  options: { id: string; name: string }[];
  apply: (school: string, period: number) => void;
  dates?: string[];
  all?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [draft, setDraft] = useState(school);
  const [p, setP] = useState(period);
  const [q, search] = useState("");
  const choices = [
    ...(all ? [{ id: "*", name: "All campuses" }] : []),
    { id: "", name: "Nationwide" },
    ...options,
  ].filter((s) => fold(s.name).includes(fold(q)));
  function reset(id: string, n: number) {
    setDraft(id);
    setP(n);
    search("");
  }
  return (
    <>
      <button
        className="filterOpen"
        aria-haspopup="dialog"
        onClick={() => {
          reset(school, period);
          ref.current?.showModal();
        }}
      >
        <SlidersHorizontal size={17} />
        Filters
      </button>
      <dialog ref={ref} className="chartDialog" aria-label="Chart filters">
        <div className="dialogHead">
          <h2>Chart filters</h2>
          <button aria-label="Close" onClick={() => ref.current?.close()}>
            <X />
          </button>
        </div>
        <h3>Campus</h3>
        <input
          type="search"
          aria-label="Search campuses"
          placeholder="Search by name or initials"
          value={q}
          onChange={(e) => search(e.target.value)}
        />
        <div role="group" aria-label="Campuses" className="choices">
          {choices.map((c) => (
            <button
              key={c.id}
              aria-pressed={draft === c.id}
              onClick={() => setDraft(c.id)}
            >
              {c.name}
            </button>
          ))}
          {!choices.length && <p>No campuses found.</p>}
        </div>
        <h3>
          Period <small aria-live="polite">{dates?.[p]}</small>
        </h3>
        <div role="group" aria-label="Chart period" className="periodChoices">
          {(all ? ["All", ...periods] : periods).map((value, i) => {
            const n = all ? i - 1 : i;
            return (
              <button
                key={value}
                aria-pressed={p === n}
                onClick={() => setP(n)}
              >
                {value}
              </button>
            );
          })}
        </div>
        <div className="dialogHead">
          <button onClick={() => reset(all ? "*" : "", all ? -1 : 0)}>
            Reset all
          </button>
          <button
            className="apply"
            onClick={() => {
              ref.current?.close();
              apply(draft, p);
            }}
          >
            Apply filters
          </button>
        </div>
      </dialog>
    </>
  );
}
export function Editions({
  dates,
  index,
  choose,
  caption,
  latest,
}: {
  dates: string[];
  index: number;
  choose: (n: number) => void;
  caption: string;
  latest?: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  return (
    <div className="editionNav">
      <button
        aria-label="Previous edition"
        disabled={index < 0 || index >= dates.length - 1}
        onClick={() => choose(index + 1)}
      >
        <ChevronLeft />
      </button>
      <button
        aria-label={
          dates[index] ? "Chart history · " + dates[index] : "Chart history"
        }
        aria-haspopup="dialog"
        onClick={() => dialog.current?.showModal()}
      >
        <CalendarDays size={18} />
        {dates[index] ?? "Chart history"}
      </button>
      <button
        aria-label="Next edition"
        disabled={index <= 0}
        onClick={() => choose(index - 1)}
      >
        <ChevronRight />
      </button>
      {(index !== 0 || latest) && (
        <button onClick={() => (latest ? latest() : choose(0))}>Latest</button>
      )}
      <dialog className="chartDialog" aria-label="Chart history" ref={dialog}>
        <div className="dialogHead">
          <h2>Chart history</h2>
          <button aria-label="Close" onClick={() => dialog.current?.close()}>
            <X />
          </button>
        </div>
        <p>{caption}</p>
        <div className="choices archive">
          {dates.map((date, n) => (
            <button
              key={n}
              aria-pressed={n === index}
              onClick={() => {
                dialog.current?.close();
                choose(n);
              }}
            >
              {date}
              {n === 0 && !latest ? " · Latest" : ""}
            </button>
          ))}
        </div>
      </dialog>
    </div>
  );
}
