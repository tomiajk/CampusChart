"use client";
import { Loading } from "../../components/loading";
import { useEffect, useState, useRef } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Download } from "lucide-react";
import { z } from "zod";
import { uuid } from "../../lib/charts";
import { request, currentAccount, AccountError } from "../../services/account";
import { getDemo } from "../account/demo";
import { catalogue } from "../studio/preview";
import { sampleReport } from "./sample";
import { download } from "./export";
import { Trend } from "./trend";
import {
  periods,
  scope,
  span,
  measured,
  live,
  label,
  delta,
  format,
  type Report,
  type Period,
  type Field,
  type Split,
} from "./model";
const base = "/account/analytics";
const studio = "/account/studio/";
const info = z.object({
  id: uuid,
  metadata: z.object({ title: z.string().optional() }),
});
async function songName(id: string, signal: AbortSignal) {
  const song = info.parse(
    await request("me/songs/" + id, "GET", undefined, signal),
  );
  if (song.id === id) return song.metadata.title;
}
async function configured(
  name: string,
  period: Period,
  id: string | undefined,
  signal: AbortSignal,
) {
  const endpoint = id ? "me/songs/" + id + "/analytics" : "me/analytics";
  const r = live(
    await request(endpoint + "?period=" + period, "GET", undefined, signal),
    period,
    name,
    id,
  );
  // Optional title reads can fail for collaborators who have report access but do not own the draft.
  await Promise.allSettled(
    id
      ? [
          songName(id, signal).then((title) => {
            if (title) r.title = title;
          }),
        ]
      : r.songs.map(async (s) => {
          s.title = (await songName(s.id, signal)) || s.title;
        }),
  );
  return r;
}

export function AnalyticsPage({
  sample,
  id,
  period,
}: {
  sample: boolean;
  id?: string;
  period: Period;
}) {
  const router = useRouter();
  const [r, set] = useState<Report | null>();
  const [artist, name] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    const signal = AbortSignal.any([
      controller.signal,
      AbortSignal.timeout(20000),
    ]);
    async function load() {
      const saved = sample ? getDemo() : undefined;
      if (sample && !saved?.active) {
        router.replace("/sign-in");
        return;
      }
      const profile = sample ? saved : await currentAccount();
      if (controller.signal.aborted) return;
      if (profile?.role !== "artist") {
        router.replace("/account");
        return;
      }
      name(profile.name);
      if (id && !uuid.safeParse(id).success) throw Error();
      const data = sample
        ? sampleReport(profile.name, catalogue(), period, id)
        : await configured(profile.name, period, id, signal);
      if (!controller.signal.aborted) set(data);
    }
    load().catch((e) => {
      if (controller.signal.aborted) return;
      if (e instanceof AccountError && e.status === 401)
        router.replace("/sign-in");
      else set(null);
    });
    return () => controller.abort();
  }, [id, period, router, sample]);
  if (r === undefined) return <Loading label="Loading analytics…" overlay />;
  if (!r)
    return (
      <div className="analysisPage">
        <h1>Analytics unavailable</h1>
        <p>
          This report could not be loaded. Check your access or try again later.
        </p>
        <Link href={id && artist ? base + "?period=" + period : "/account"}>
          {id && artist ? "All songs" : "Back to account"} →
        </Link>
      </div>
    );
  return <ReportView report={r} />;
}
function useCampusNames(r: Report) {
  const [names, set] = useState<Record<string, string>>({
    unknown: "Unknown campus",
  });
  useEffect(() => {
    if (r.sample) return;
    const controller = new AbortController();
    // Only resolve IDs already disclosed in the private aggregates. Bound lookups on large partitions.
    const ids = new Set([
      ...Object.keys(r.current.campuses.views ?? {}),
      ...Object.keys(r.current.mix ?? {}),
    ]);
    for (const id of [...ids]
      .filter((value) => uuid.safeParse(value).success)
      .slice(0, 8)) {
      request(
        "institutions/" + id,
        "GET",
        undefined,
        AbortSignal.any([controller.signal, AbortSignal.timeout(5000)]),
      )
        .then((raw) => {
          const school = z
            .object({ id: uuid, initials: z.string(), name: z.string() })
            .parse(raw);
          if (school.id === id && !controller.signal.aborted)
            set((prev) => ({ ...prev, [id]: school.initials || school.name }));
        })
        .catch(() => {});
    }
    return () => controller.abort();
  }, [r]);
  return names;
}
function Bars({
  data,
  names,
}: {
  data: Split | undefined;
  names?: Record<string, string>;
}) {
  const rows = Object.entries(data ?? {}).sort((a, b) => b[1] - a[1]);
  const max = Math.max(1, ...rows.map((row) => Math.abs(row[1])));
  return rows.length ? (
    rows.map(([name, value]) => (
      <div key={name} className="insightBar">
        <div className="reportRow">
          <span>{names?.[name] ?? name}</span>
          <strong>{format(value)}</strong>
        </div>
        <div>
          <i style={{ width: (Math.abs(value) * 100) / max + "%" }} />
        </div>
      </div>
    ))
  ) : (
    <p>{data ? "No recorded activity." : "Breakdown unavailable."}</p>
  );
}
function Performance({ r, k }: { r: Report; k: Field }) {
  const fields = scope(r.id);
  const [details, setDetails] = useState<
    Record<string, { likes: number | null; saves: number | null }>
  >({});
  const [busy, setBusy] = useState(false);
  const [attempted, finish] = useState(false);
  const ref = useRef<AbortController | null>(null);
  useEffect(() => () => ref.current?.abort(), []);
  // A song overview only contains views. Avoid fetching five full reports until requested.
  async function compareSongs() {
    const controller = new AbortController();
    ref.current = controller;
    setBusy(true);
    await Promise.allSettled(
      r.songs.map(async (song) => {
        const raw = await request(
          "me/songs/" + song.id + "/analytics?period=" + r.period,
          "GET",
          undefined,
          AbortSignal.any([controller.signal, AbortSignal.timeout(12000)]),
        );
        const report = live(raw, r.period, r.artist, song.id);
        if (
          report.current.start !== r.current.start ||
          report.current.end !== r.current.end ||
          controller.signal.aborted
        )
          return;
        const { likes, saves } = report.current.values;
        setDetails((prev) => ({ ...prev, [song.id]: { likes, saves } }));
      }),
    );
    if (!controller.signal.aborted) {
      setBusy(false);
      finish(true);
    }
  }
  return r.id ? (
    <>
      <h2>Engagement breakdown</h2>
      <div className="songStats">
        <small>Metric</small>
        <small>Now</small>
        <small>Prior</small>
        <small>Change</small>
      </div>
      {fields.map((f) => (
        <div className="songStats" key={f}>
          <span>{label(f, r.id, r.sample)}</span>
          <span>{format(r.current.values[f])}</span>
          <span>{format(r.previous.values[f])}</span>
          <span>{delta(r.current.values[f], r.previous.values[f])}</span>
        </div>
      ))}
    </>
  ) : (
    <>
      <h2>Song performance</h2>
      <p>
        {r.sample
          ? "Choose a song for its full report."
          : "Top songs by views. Open a song for engagement details."}
      </p>
      {r.songs.length ? (
        <>
          <div className="songStats">
            <small>Song</small>
            <small>Views</small>
            <small>Likes</small>
            <small>Saves</small>
          </div>
          {!r.sample && !attempted && (
            <button
              className="compareSongs"
              disabled={busy}
              onClick={compareSongs}
            >
              {busy ? <Loading label="Loading likes and saves…" /> : "Show likes and saves"}
            </button>
          )}
          {r.songs.map((s) => (
            <Link
              className="songStats"
              key={s.id}
              href={
                base +
                "/" +
                s.id +
                "?period=" +
                r.period +
                "&metric=" +
                (k === "followers" ? "views" : k)
              }
            >
              <span>{s.title} ›</span>
              <span>{format(s.views)}</span>
              <span>{format(details[s.id]?.likes ?? s.likes)}</span>
              <span>{format(details[s.id]?.saves ?? s.saves)}</span>
            </Link>
          ))}
        </>
      ) : (
        <Link href="/account/studio">Browse studio songs →</Link>
      )}
    </>
  );
}
function ReportView({ report: r }: { report: Report }) {
  const router = useRouter();
  const id = r.id;
  const fields = scope(id);
  const [k, pick] = useState<Field>(
    () =>
      fields.find(
        (f) => f === new URLSearchParams(location.search).get("metric"),
      ) ?? fields[0],
  );
  const [busy, wait] = useState(false),
    [error, warn] = useState("");
  const abort = useRef<AbortController | null>(null);
  useEffect(() => () => abort.current?.abort(), []);
  async function save() {
    wait(true);
    warn("");
    const controller = new AbortController();
    abort.current = controller;
    try {
      await download(
        r,
        AbortSignal.any([controller.signal, AbortSignal.timeout(20000)]),
      );
    } catch (e) {
      if (!controller.signal.aborted)
        warn(
          e instanceof AccountError
            ? e.message
            : "Could not download the export. Check your access and try again.",
        );
    } finally {
      if (!controller.signal.aborted) wait(false);
    }
  }
  const names = useCampusNames(r);
  const ready = measured(r);
  const c = r.current,
    p = r.previous;
  const prior = base + "?period=" + r.period + "&metric=" + k;
  const path = base + (id ? "/" + id : "");
  const title = label(k, id, r.sample);
  return (
    <div className="analysisPage">
      <div className="reportTop">
        <Link aria-label="Back" href={id ? prior : "/account"}>
          <ArrowLeft />
        </Link>
        <strong>{id ? "Song analytics" : "Artist analytics"}</strong>
        <button className="outline" disabled={!ready || busy} onClick={save}>
          <Download size={17} />
          {busy ? "Exporting…" : "Export CSV"}
        </button>
      </div>
      {error && <p role="alert">{error}</p>}
      <div className="reportHero reportRow">
        <div>
          <small>
            CAMPUSCHARTS · {r.sample ? "SAMPLE DATA" : "PRIVATE REPORT"}
          </small>
          <h1>{r.title}</h1>
          <p>
            {id ? r.artist : "All songs"} · {span(c)}
          </p>
        </div>
        <div className="periods">
          {(Object.keys(periods) as Period[]).map((period) => (
            <button
              key={period}
              aria-pressed={r.period === period}
              onClick={() => {
                if (period !== r.period)
                  router.replace(path + "?period=" + period + "&metric=" + k, {
                    scroll: false,
                  });
              }}
            >
              {periods[period]}
            </button>
          ))}
        </div>
      </div>
      {id && (
        <div className="reportRow">
          <Link href={prior}>← All songs</Link>
          <Link href={studio + id}>Song details ›</Link>
        </div>
      )}
      {!ready ? (
        <div className="insightCard">
          <h2>Analytics unavailable</h2>
          <p>
            {r.sample
              ? "This release has no sample activity. Its metrics are excluded from the totals."
              : "No measured activity is available for these windows."}
          </p>
        </div>
      ) : (
        <>
          <div className="insightTiles">
            {fields.map((f) => (
              <button aria-pressed={k === f} key={f} onClick={() => pick(f)}>
                {label(f, id, r.sample)}
                <strong>
                  {f === "followers" && (c.values[f] ?? 0) > 0 ? "+" : ""}
                  {format(c.values[f])}
                </strong>
                <small>{delta(c.values[f], p.values[f])}</small>
              </button>
            ))}
          </div>
          <p className="compareNote">
            Changes vs {span(p)} · Previous {periods[r.period]}
          </p>
          {!r.sample && c.status !== "complete" && (
            <p role="status">
              Selected window · {c.status.replaceAll("_", " ")}
            </p>
          )}
          <div className="insightGrid">
            <div className="insightCard">
              <div className="reportRow">
                <h2>{title}</h2>
                <small>{r.period === "12w" ? "Weekly" : "Daily"}</small>
              </div>
              <p>
                {k === "followers"
                  ? format(c.closing) +
                    " followers at period end · " +
                    format(c.opening) +
                    " at start"
                  : k === "clicks"
                    ? "Outbound clicks from CampusCharts."
                    : "Activity on CampusCharts only."}
              </p>
              <Trend report={r} metric={k} />
            </div>
            <div className="insightCard">
              <h2>By campus</h2>
              <p>
                {r.sample
                  ? title + " by fan campus"
                  : "Supporters by institution"}
              </p>
              <Bars names={names} data={c.campuses[k]} />
              {k === "followers" && (
                <div className="audienceSplit">
                  <strong>Follower mix</strong>
                  {c.mix ? (
                    Object.entries(c.mix).map(([name, count]) => (
                      <div className="reportRow" key={name}>
                        <span>{names[name] ?? name}</span>
                        <span>
                          {format(count)}
                          {c.closing
                            ? " · " +
                              ((count * 100) / c.closing).toFixed(1) +
                              "%"
                            : ""}
                        </span>
                      </div>
                    ))
                  ) : (
                    <p>Breakdown unavailable.</p>
                  )}
                </div>
              )}
            </div>
          </div>
          <div className="insightGrid">
            <div className="insightCard">
              <Performance r={r} k={k} />
            </div>
            <div className="insightCard">
              <h2>Link clicks</h2>
              <p>
                Destinations opened from CampusCharts. These clicks don’t
                confirm streams.
              </p>
              <Bars data={c.destinations} />
            </div>
          </div>
          <details className="reportNotes">
            <summary>How to read this report</summary>
            <p>
              {r.sample
                ? "Sample activity ends on 14 December 2026."
                : "Intervals use complete Lagos days. Small audience groups may be withheld. Artist likes include profile and song likes."}{" "}
              A dash means no data, including dates before a release. Changes
              compare the preceding window of equal length. Provider counters
              are excluded. Report filters do not change chart placement.
            </p>
          </details>
        </>
      )}
    </div>
  );
}
