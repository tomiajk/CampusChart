import { movement, points, type Entry } from "../lib/charts";
import Link from "next/link";
import { Portrait } from "./portrait";
import { ChevronDown } from "lucide-react";
function href(row: Entry, kind: string, edition?: string, from?: string) {
  const id =
    row.tile === undefined
      ? row.id
      : "sample-" + row.tile + (row.track ? "-" + row.track : "");
  return id && row.name
    ? "/" +
        kind +
        "s/" +
        id +
        (edition
          ? "?edition=" + edition
          : from
            ? "?from=" + encodeURIComponent(from)
            : "")
    : null;
}
export default function Board({
  entries,
  from,
  scope = "Nationwide",
  edition,
  kind,
}: {
  entries: Entry[];
  from?: string;
  scope?: string;
  edition?: string;
  kind: string;
}) {
  const first = entries[0];
  if (!first) return <p>No placements in this edition.</p>;
  const name = (row: Entry) =>
    row.name ?? (row.id ? kind + " · " + row.id : "Unavailable " + kind);
  return (
    <div className="board">
      {first.tile !== undefined && (
        <aside>
          <Link href={href(first, kind, edition, from)!}>
            <Portrait tile={first.tile} />
            <b>#1 {scope}</b>
            <div>
              <strong>{name(first)}</strong>
              {first.subtitle} · {points(first.units)} pts
            </div>
          </Link>
        </aside>
      )}
      <section className="min-w-0 flex-1">
        <div className="labels">
          <span>Rank</span>
          <span>Move</span>
          <span>{kind}</span>
          <span>Points</span>
        </div>
        {entries.map((row) => (
          <div className="chartRow" key={row.position}>
            <div className="placement">
              <b>{row.position}</b>
              <span className={row.movement} aria-label={row.movement}>
                {movement(row)}
              </span>
              <span className="flex items-center gap-3 min-w-0">
                {row.tile !== undefined && <Portrait tile={row.tile} />}
                <span className="truncate">
                  {href(row, kind, edition, from) ? (
                    <Link
                      prefetch={false}
                      href={href(row, kind, edition, from)!}
                    >
                      {name(row)}
                    </Link>
                  ) : (
                    name(row)
                  )}
                  <small>{row.subtitle}</small>
                </span>
              </span>
              <b>{points(row.units)}</b>
            </div>
            <details>
              <summary
                aria-label={`Chart history for ${name(row)}, rank ${row.position}`}
              >
                <ChevronDown size={16} aria-hidden />
              </summary>
              <p>
                Peak #{row.peak} · {row.appearances}{" "}
                {row.appearances === 1 ? "appearance" : "appearances"}
                {row.id && !row.name && <small>{name(row)}</small>}
              </p>
            </details>
          </div>
        ))}
      </section>
    </div>
  );
}
