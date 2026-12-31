import Link from "next/link";
import { Row } from "../discovery/row";
import type { Placement } from "./model";
export function Panel({
  heading,
  rows,
  from,
  full,
  description,
}: {
  heading: string;
  rows: Placement[];
  from: string;
  full?: string;
  description?: string;
}) {
  return (
    <section>
      <div className="panelHeading">
        <h2>{heading}</h2>
        {full && (
          <Link
            href={full}
            aria-label={"Full chart › " + heading.toLowerCase()}
          >
            Full chart ›
          </Link>
        )}
      </div>
      {description && <p>{description}</p>}
      {!rows.length && <p>No entries this week.</p>}
      {rows.map((r) => (
        <div className="ranked" key={r.id}>
          {r.position && <b>{r.position}</b>}
          <Row from={from} item={r} />
          {r.change && (
            <b
              className={
                r.change.startsWith("↑")
                  ? "rise"
                  : r.change.startsWith("↓")
                    ? "fall"
                    : ""
              }
            >
              {r.change}
            </b>
          )}
        </div>
      ))}
    </section>
  );
}
