import { Loading } from "../../components/loading";
import { useState, useEffect } from "react";
import { z } from "zod";
import { request } from "../../services/account";
const recap = z.object({
  saves: z.number(),
  likes: z.number(),
  favourites: z.number(),
  follows: z.number(),
});
const report = recap.extend({
  genres: z.record(z.string(), z.number().int().nonnegative()).optional(),
});

function RecapCard({ year }: { year: string }) {
  const [status, say] = useState("");
  async function download() {
    say("Preparing…");
    try {
      const response = await fetch("/v1/me/recaps/" + year + "/card", {
        mode: "same-origin",
        cache: "no-store",
        redirect: "error",
        signal: AbortSignal.timeout(12000),
      });
      if (!response.ok || response.headers.get("content-type") !== "image/png")
        throw Error();
      const link = document.createElement("a");
      link.href = URL.createObjectURL(await response.blob());
      link.download = "CampusCharts-" + year + ".png";
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 30000);
      say("Download started.");
    } catch {
      say("Recap card unavailable. Please try again later.");
    }
  }
  return (
    <>
      <p>Save a copy to your device. Nothing is posted automatically.</p>
      <button
        className="dashButton"
        disabled={status === "Preparing…"}
        onClick={download}
      >
        Download recap PNG
      </button>
      <small role="status">{status}</small>
    </>
  );
}
const progress = z.object({
  items: z.array(
    z.object({
      code: z.string(),
      count: z.number(),
      threshold: z.number().positive(),
    }),
  ),
});
// Optional private modules fail independently. Fetch reports only on demand.
function useReport<T>(path: string, schema: z.ZodType<T>) {
  const [value, set] = useState<T | null>();
  useEffect(() => {
    if (!path) return;
    let active = true;
    request(path)
      .then((data) => {
        if (active) set(schema.parse(data));
      })
      .catch(() => {
        if (active) set(null);
      });
    return () => {
      active = false;
    };
  }, [path, schema]);
  return value;
}
export function Recap({ preview }: { preview?: z.infer<typeof recap> }) {
  const [open, show] = useState(false);
  const year = new Intl.DateTimeFormat("en", {
    year: "numeric",
    timeZone: "Africa/Lagos",
  }).format(new Date());
  const current = useReport(
    !preview && open ? "me/recaps/" + year : "",
    report,
  );
  const values = preview || (current ? recap.parse(current) : current);
  return (
    <>
      <button
        className="recordCC"
        onClick={() => show(!open)}
        aria-expanded={open}
      >
        <small>YOUR YEAR IN MUSIC</small>
        <strong>{year} recap</strong>
        {open ? "Close" : "View recap →"}
      </button>
      {open &&
        (values ? (
          <>
            <p>
              {preview
                ? "Sample recap based on this browser’s current library."
                : "Your activity this year"}
            </p>
            <div className="collectionCC">
              {Object.entries(values).map(([label, value]) => (
                <b key={label}>
                  {value} {label}
                </b>
              ))}
            </div>
            {!preview && (
              <>
                {Object.entries(current?.genres ?? {}).map(([genre, count]) => (
                  <p key={genre}>
                    {genre} · {count}
                  </p>
                ))}
                <RecapCard year={year} />
              </>
            )}
          </>
        ) : (
          <p>{values === null ? "Recap unavailable." : <Loading />}</p>
        ))}
    </>
  );
}
export function Goals({ preview }: { preview?: number[] }) {
  const data = useReport(preview ? "" : "me/badges/progress", progress);
  const rows = preview
    ? ["Collector", "Talent scout", "Campus explorer", "Music fan"].map(
        (code, i) => ({ code, count: preview[i], threshold: [3, 2, 3, 5][i] }),
      )
    : data?.items;
  return (
    <>
      <h2 id="achievements">Achievements</h2>
      {preview && <p>First step · You joined CampusCharts.</p>}
      {rows ? (
        rows.map(({ code, count, threshold }) => (
          <div className="goalCC" key={code}>
            <b>{code.replaceAll("_", " ")}</b> · {Math.min(count, threshold)} /{" "}
            {threshold}
            {preview && (
              <small>
                {
                  (
                    {
                      Collector: "Save three different songs.",
                      "Talent scout": "Favourite two artists.",
                      "Campus explorer": "Follow artists from three campuses.",
                      "Music fan": "Like five different songs.",
                    } as Record<string, string>
                  )[code]
                }
              </small>
            )}
            <progress
              aria-label={code}
              value={Math.min(count, threshold)}
              max={threshold}
            />
          </div>
        ))
      ) : (
        <p>{data === null ? "Progress unavailable." : <Loading />}</p>
      )}
    </>
  );
}
