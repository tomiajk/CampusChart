"use client";
import { Mic2, Music2 } from "lucide-react";
import { Scene } from "../../components/scene";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { date } from "../../lib/charts";
import { periods } from "../campuses/model";
import { Editions, Filters } from "./controls";
import type { Summary } from "../../services/charts";

export function Current({
  items,
  offset,
  names,
}: {
  items: Summary[];
  offset: number;
  names: Record<string, string>;
}) {
  const params = useSearchParams();
  const router = useRouter();
  const scope = params.get("campus");
  const school = !scope || scope === "*" ? "" : scope;
  const period = periods.findIndex(
    (p) => p.toLowerCase() === params.get("period"),
  );
  const requested = params.get("kind");
  const kind = requested === "artist" || requested === "song" ? requested : "artist";
  const options = Array.from(
    new Set(items.map((i) => i.institution).filter((s): s is string => !!s)),
  ).map((id) => ({ id, name: names[id] ?? id }));
  const visible = items.filter(
    (i) =>
      kind === i.kind &&
      (period === -1 || periods[period].toLowerCase() === i.cadence) &&
      school === (i.institution ?? ""),
  );
  function url(page: number, scope = school, p = period, k = kind) {
    const query = new URLSearchParams();
    if (page) query.set("offset", String(page));
    if (scope) query.set("campus", scope);
    if (p !== -1) query.set("period", periods[p].toLowerCase());
    if (k !== "artist") query.set("kind", k);
    return query.size ? "/?" + query : "/";
  }
  return (
    <>
      <div className="chartHeading">
        <h1>Latest charts</h1>
        <Filters
          all
          options={options}
          school={school}
          period={period}
          apply={(scope, p) => router.replace(url(offset, scope, p))}
        />
      </div>
      <div className="kindSwitch" role="group" aria-label="Chart type">
        {(["artist", "song"] as const).map((k) => (
          <button
            key={k}
            aria-pressed={kind === k}
            onClick={() => router.replace(url(offset, school, period, k))}
          >
            {k === "artist" ? <Mic2 size={16} /> : <Music2 size={16} />}
            {k === "artist" ? "Artists" : "Songs"}
          </button>
        ))}
      </div>
      {(offset > 0 || items.length === 50) && (
        <small>Filters apply to this page of published charts.</small>
      )}
      {!visible.length && (
        items.length === 0 && offset === 0 ? (
          <Scene kind="charts" title="No charts published yet">
            The first edition will appear here after review.
          </Scene>
        ) : (
          <Scene kind="search" title="No matching editions on this page."
            action={school || period !== -1 || offset ? <Link href={url(0, "", -1)}>Clear filters</Link> : <Link href={url(0, "", -1, kind === "artist" ? "song" : "artist")}>View {kind === "artist" ? "songs" : "artists"}</Link>}>
            Try a different chart or change the filters.
          </Scene>
        )
      )}
      {visible.map((item) => (
        <Link
          prefetch={false}
          className="card"
          key={item.id}
          href={"/editions/" + item.id}
        >
          <strong className="capitalize">
            {item.cadence} {item.kind}s
          </strong>{" "}
          · {date(item.starts_at)}
          <small>
            {item.institution
              ? (names[item.institution] ?? "Campus " + item.institution)
              : "Nationwide"}
            {item.delayed ? " · Next edition delayed" : ""}
          </small>
        </Link>
      ))}
      <nav className="flex justify-between">
        {offset > 0 && <Link href={url(offset - 50)}>← Previous</Link>}
        {items.length === 50 && (
          <Link href={url(offset + 50)}>More charts →</Link>
        )}
      </nav>
    </>
  );
}

export function PublicHistory({
  items,
  id,
  offset,
  caption,
}: {
  items: Summary[];
  id: string;
  offset: number;
  caption: string;
}) {
  const router = useRouter();
  const index = items.findIndex((item) => item.id === id);
  const page = (n: number) => "/editions/" + id + "?archive=" + n;
  return (
    <>
      {items.length > 0 ? (
        <Editions
          dates={items.map((i) => date(i.starts_at))}
          index={index}
          caption={caption}
          choose={(n) =>
            router.push(
              "/editions/" + items[n].id + (offset ? "?archive=" + offset : ""),
            )
          }
          latest={
            offset
              ? () => router.push("/editions/" + id + "?archive=latest")
              : undefined
          }
        />
      ) : (
        <p>No older editions.</p>
      )}
      <nav aria-label="Archive pages" className="flex gap-4">
        {offset > 0 && <Link href={page(offset - 50)}>Newer history</Link>}
        {items.length === 50 && (
          <Link href={page(offset + 50)}>Older history</Link>
        )}
      </nav>
    </>
  );
}
