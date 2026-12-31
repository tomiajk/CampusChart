import { useState } from "react";
import { ProviderProof } from "../platforms/provider-proof";
import Link from "next/link";
import { z } from "zod";
import { AccountError, request } from "../../services/account";
import { channels, type Grant } from "../platforms/model";

const count = z.number().int().nonnegative().nullable();
const observation = z.object({
  provider: z.literal("youtube"),
  recording_id: z.string(),
  status: z.string(),
  views: count,
  likes: count,
  comments: count,
});
const stats = observation.extend({
  succeeded_at: z.string().nullable(),
  unavailable: z.record(z.string(), z.string()),
});
const report = z.object({
  observations: z.array(
    observation.extend({
      observed_at: z.string().nullable(),
      likes_reason: z.string().nullable(),
    }),
  ),
});
type Stats = z.infer<typeof stats>;
function Counts({
  item,
  date,
  reasons,
}: {
  item: z.infer<typeof observation>;
  date: string | null;
  reasons: Record<string, string>;
}) {
  return (
    <div>
      <p>
        YouTube · {item.recording_id} · {item.status.replaceAll("_", " ")}
      </p>
      <dl>
        {(["views", "likes", "comments"] as const).map((key) => (
          <div key={key}>
            <dt>{key}</dt>
            <dd>{item[key] ?? reasons[key] ?? "Unavailable"}</dd>
          </div>
        ))}
      </dl>
      {date && <small>Last observed · {new Date(date).toLocaleString()}</small>}
    </div>
  );
}
export function VideoStats({
  id,
  manual,
  enabled,
  changed,
}: {
  id: string;
  manual: boolean;
  enabled: boolean;
  changed: () => void;
}) {
  const [proof, requireProof] = useState(false);
  const base = "me/links/" + id;
  const [data, set] = useState<Stats>();
  const [grants, choose] = useState<Grant[]>();
  const [busy, wait] = useState(false);
  const [message, say] = useState("");
  async function run(
    action: "read" | "enable" | "disable" | "refresh",
    connection?: string,
  ) {
    wait(true);
    say("");
    try {
      if (action !== "read") {
        await request(
          base + (action === "refresh" ? "/refresh" : "/analytics"),
          action === "disable" ? "DELETE" : "POST",
          connection ? { connection_id: connection } : undefined,
        );
        changed();
        set(undefined);
        choose(undefined);
        if (action === "disable") {
          say("Statistics removed. The video remains linked.");
          return;
        }
        if (action === "refresh")
          say("Refresh queued. Check statistics again after processing.");
      }
      try {
        set(stats.parse(await request(base + "/analytics")));
        choose(undefined);
      } catch (e) {
        if (!(e instanceof AccountError && e.status === 404)) throw e;
        set(undefined);
        choose(
          channels
            .parse(await request("me/connections"))
            .filter((c) => c.state === "connected"),
        );
      }
    } catch (e) {
      set(undefined);
      choose(undefined);
      if (e instanceof AccountError && e.status === 403) {
        requireProof(true);
        return;
      }
      say(
        e instanceof AccountError && e.status === 429
          ? "Refresh unavailable. Allow one hour between requests."
          : e instanceof AccountError && e.status === 404
            ? "No statistics to remove."
            : e instanceof AccountError && e.status === 409
              ? "Check publication and channel access, then reload statistics."
              : "Could not confirm video statistics. Check again.",
      );
    } finally {
      wait(false);
    }
  }
  return (
    <fieldset disabled={busy}>
      <legend>YouTube statistics</legend>
      {enabled ? (
        <button
          className="dashButton"
          type="button"
          onClick={() => run("read")}
        >
          Check statistics
        </button>
      ) : (
        <details>
          <summary>Statistics unavailable</summary>
          <button type="button" onClick={() => run("disable")}>
            Remove statistics
          </button>
        </details>
      )}
      {proof && (
        <ProviderProof
          verified={() => {
            requireProof(false);
            if (enabled) void run("read");
          }}
        />
      )}
      {message && <p role="status">{message}</p>}
      {enabled && grants && (
        <>
          <p>
            Authorize the channel that owns this public video to collect views,
            likes and comments for this release. These counts do not affect
            charts.
          </p>
          {grants.map((c) => (
            <button
              type="button"
              className="dashButton"
              key={c.id}
              onClick={() => run("enable", c.id)}
            >
              Enable statistics · {c.external_id}
            </button>
          ))}
          <Link href="/account/platforms">Manage YouTube connections</Link>
        </>
      )}
      {enabled && data && (
        <>
          <Counts
            item={data}
            date={data.succeeded_at}
            reasons={data.unavailable}
          />
          {manual &&
            data.status !== "permission_required" &&
            data.status !== "removed" && (
              <button
                type="button"
                className="dashButton"
                onClick={() => run("refresh")}
              >
                Refresh from YouTube
              </button>
            )}
          <button
            type="button"
            className="dashButton"
            onClick={() => run("disable")}
          >
            Remove statistics
          </button>
        </>
      )}
    </fieldset>
  );
}
export function ProviderReport({ id }: { id: string }) {
  const [data, set] = useState<z.infer<typeof report>>();
  const [busy, wait] = useState(false);
  const [error, warn] = useState(false);
  async function load() {
    wait(true);
    warn(false);
    set(undefined);
    try {
      set(report.parse(await request("me/songs/" + id + "/provider-stats")));
    } catch {
      warn(true);
    } finally {
      wait(false);
    }
  }
  return (
    <section>
      <button
        className="dashButton"
        type="button"
        disabled={busy}
        onClick={load}
      >
        View provider report
      </button>
      {error && (
        <p role="alert">
          Report unavailable. Check release and account access.
        </p>
      )}
      {data && (
        <>
          <h3>Provider observations</h3>
          <p>Separate from CampusCharts activity and rankings.</p>
          {!data.observations.length && <p>No authorized observations.</p>}
          {data.observations.map((item) => (
            <Counts
              key={item.recording_id}
              item={item}
              date={item.observed_at}
              reasons={{ likes: item.likes_reason ?? "Unavailable" }}
            />
          ))}
        </>
      )}
    </section>
  );
}
