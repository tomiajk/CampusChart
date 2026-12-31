import { chartUrl } from "../charts/selection";
import Link from "next/link";
import { Portrait } from "../../components/portrait";
import { winners } from "./sample";
import { periods } from "./model";
export function Champions({
  code,
  period,
  base,
}: {
  code: string;
  period: number;
  base: string;
}) {
  const rows = winners(code, period).map(({ date, offset, artist, song }) => {
    const url = (kind: string) =>
      chartUrl({ school: code, song: kind === "song", period, offset });
    return (
      <div className="champion" key={offset}>
        <Link href={url("artist")}>{date} ›</Link>
        {[artist, song].map((row) => (
          <Link key={row.kind} href={url(row.kind)}>
            <Portrait tile={row.tile!} />
            <span>
              {row.name}
              {row.kind === "song" && <small>{row.subtitle}</small>}
            </span>
          </Link>
        ))}
      </div>
    );
  });
  return (
    <section className="champions">
      <div className="panelHeading">
        <h2>Past champions</h2>
        <nav aria-label="Champion period" className="schoolSwitch">
          {periods.map((p, i) => (
            <Link
              key={p}
              aria-current={i === period ? "page" : undefined}
              scroll={false}
              href={base.replace("period=" + period, "period=" + i)}
            >
              {p}
            </Link>
          ))}
        </nav>
      </div>
      <div className="champion">
        <b>Edition</b>
        <b>#1 Artist</b>
        <b>#1 Song</b>
      </div>
      {rows.slice(0, 3)}
      {rows.length > 3 && (
        <details key={period}>
          <summary>More editions ({rows.length - 3})</summary>
          {rows.slice(3)}
        </details>
      )}
    </section>
  );
}
