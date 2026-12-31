import { Fragment } from "react";
import { date, format, label, type Field, type Report } from "./model";
export function Trend({
  report: r,
  metric: k,
}: {
  report: Report;
  metric: Field;
}) {
  const n = r.series.length / 2;
  const selected = r.series.slice(n),
    prior = r.series.slice(0, n);
  const values = r.series.map((b) => b.values[k]).filter((v) => v !== null);
  const high = Math.max(0, ...values),
    low = Math.min(0, ...values);
  const max = high === low ? 1 : high;
  const x = (i: number) => 60 + (i * 404) / (n - 1);
  const y = (v: number) => 16 + (135 * (max - v)) / (max - low);
  const title = label(k, r.id, r.sample);
  return (
    <>
      <svg
        role="img"
        className="insightPlot"
        viewBox="0 0 480 185"
        aria-label={title + " trend, values in table below"}
      >
        {Array.from(
          new Set([
            low,
            low < 0 && max > 0 ? 0 : Math.round((low + max) / 2),
            max,
          ]),
        ).map((v) => (
          <Fragment key={v}>
            <path d={"M60 " + y(v) + "H464"} stroke="#e4e1db" />
            <text x="0" y={y(v) + 4}>
              {Intl.NumberFormat("en", { notation: "compact" }).format(v)}
            </text>
          </Fragment>
        ))}
        {[prior, selected].map((window, j) => {
          let path = "",
            gap = true;
          const dots = window.map((b, i) => {
            const v = b.values[k];
            if (v === null) {
              gap = true;
              return null;
            }
            path += (gap ? "M" : "L") + x(i) + " " + y(v);
            gap = false;
            return (
              <circle key={i} cx={x(i)} cy={y(v)} r="3.5">
                <title>{date(b.start) + " · " + format(v)}</title>
              </circle>
            );
          });
          return (
            <g key={j} stroke={j ? "#db4a13" : "#20786f"} fill="white">
              <path
                d={path}
                strokeWidth={3}
                fill="none"
                strokeDasharray={j ? "none" : "6 5"}
              />
              {dots}
            </g>
          );
        })}
        <text x="60" y="179">
          {date(selected[0].start)}
        </text>
        <text x="464" textAnchor="end" y="179">
          {date(selected[n - 1].start)}
        </text>
      </svg>
      <details>
        <summary>Compare {r.period === "12w" ? "weeks" : "days"}</summary>
        <div
          className="reportTable"
          tabIndex={0}
          role="region"
          aria-label={title + " comparison"}
        >
          <table>
            <thead>
              <tr>
                <th>Start</th>
                <th>Value</th>
                <th>Previous start</th>
                <th>Value</th>
              </tr>
            </thead>
            <tbody>
              {selected.map((b, i) => (
                <tr key={b.start}>
                  <td>{date(b.start)}</td>
                  <td>{format(b.values[k])}</td>
                  <td>{date(prior[i].start)}</td>
                  <td>{format(prior[i].values[k])}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
      <div className="legend">
        <span>Selected · {format(r.current.values[k])}</span>
        <span>Previous · {format(r.previous.values[k])}</span>
      </div>
    </>
  );
}
