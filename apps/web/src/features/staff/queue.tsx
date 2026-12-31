import Link from "next/link";
import { useState } from "react";
import { ArrowUpRight } from "lucide-react";
import { when, words, type Row } from "./model";

export function Queue({
  items,
  view,
}: {
  items: Row[];
  view: "Overview" | "Cases" | "Appeals";
}) {
  const [scope, filter] = useState("");
  const [state, select] = useState("");
  const [late, overdue] = useState(false);
  const appeals = items.filter((row) => row.state === "appealed");
  const overview = view === "Overview";
  const source = view === "Appeals" ? appeals : items;
  const visible = source.filter(
    (row) =>
      (!scope || scope === row.queue) &&
      (!state || state === row.state) &&
      (!late || row.overdue),
  );
  return (
    <>
      {overview && (
        <div className="staffStats">
          {[
            ["In queue", items.length],
            ["Overdue", items.filter((t) => t.overdue).length],
            ["Escalated", items.filter((t) => t.escalated).length],
            ["New appeals", appeals.length],
          ].map(([name, value]) => (
            <div key={name}>
              <small>{name}</small>
              <strong>{value}</strong>
            </div>
          ))}
        </div>
      )}
      <div className="staffPanel">
        <h2>
          {overview
            ? "Priority queue"
            : view === "Appeals"
              ? "Appeals awaiting assignment"
              : "Review queue"}
        </h2>
        <p>
          {view === "Appeals"
            ? "Assigned appeals continue in Cases. Open the decision history to review the original finding."
            : "Up to 100 cases in your scope, ordered by priority and deadline."}
        </p>
        {!overview && (
          <div className="staffFilters">
            <label>
              Queue
              <select value={scope} onChange={(e) => filter(e.target.value)}>
                <option value="">All queues</option>
                {Array.from(new Set(source.map((t) => t.queue))).map((q) => (
                  <option value={q} key={q}>
                    {words(q)}
                  </option>
                ))}
              </select>
            </label>
            {view === "Cases" && (
              <label>
                Status
                <select value={state} onChange={(e) => select(e.target.value)}>
                  <option value="">All statuses</option>
                  {Array.from(new Set(source.map((t) => t.state))).map((q) => (
                    <option value={q} key={q}>
                      {words(q)}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <label>
              <input
                type="checkbox"
                checked={late}
                onChange={(e) => overdue(e.target.checked)}
              />{" "}
              Overdue only
            </label>
          </div>
        )}
        {!visible.length && (
          <p role="status">
            {source.length
              ? "No cases match your filters."
              : "No cases in this view."}
          </p>
        )}
        {visible.slice(0, overview ? 5 : 100).map((row) => (
          <Link
            key={row.id}
            prefetch={false}
            className="staffRow"
            href={"/staff/moderation/" + row.id}
          >
            <b className={"priority p" + row.priority}>P{row.priority}</b>
            <span>
              <strong>
                {words(row.category)} · {words(row.kind)}
              </strong>
              <small>
                {row.queue} · {words(row.state)}
                {row.escalated ? " · Escalated" : ""}
              </small>
            </span>
            <small className={row.overdue ? "late" : ""}>
              {row.overdue ? "Overdue" : "Due"} · {when(row.due)}
            </small>
            <ArrowUpRight aria-hidden size={18} />
          </Link>
        ))}
        {overview && (
          <Link href="/staff/moderation" prefetch={false} className="lineCC">
            View all cases ›
          </Link>
        )}
      </div>
    </>
  );
}
