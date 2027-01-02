import { Loading } from "../../components/loading";
import Link from "next/link";
import { useState } from "react";
import { z } from "zod";
import { initial, channels, type Grant } from "../platforms/model";
import { request } from "../../services/account";
import { getDemo } from "../account/demo";
import { tracks } from "./tracks";

type PickTrack = (url: string, title: string, provider?: string) => void;
export function Connections({
  sample,
  pick,
}: {
  sample: boolean;
  pick: PickTrack;
}) {
  const states: Record<string, string> = sample
    ? { ...initial, ...getDemo()?.connections }
    : {};
  const [list, set] = useState<Grant[]>();
  const [busy, wait] = useState(false);
  const [error, warn] = useState("");
  async function lookup(body?: { connection_id: string; video_id: string }) {
    wait(true);
    warn("");
    try {
      if (body) {
        const match = z
          .object({ title: z.string(), url: z.string() })
          .parse(await request("me/connections/youtube/preview", "POST", body));
        if (match.url !== "https://www.youtube.com/watch?v=" + body.video_id)
          throw Error();
        pick(match.url, match.title);
      } else
        set(
          channels
            .parse(await request("me/connections"))
            .filter((g) => g.state === "connected"),
        );
    } catch {
      warn(
        "Could not check the connected channel. Try again or paste a public track URL.",
      );
    } finally {
      wait(false);
    }
  }
  const suggestions = tracks.filter((t) => states[t.provider] === "Connected");
  return (
    <details
      onToggle={(e) => {
        if (e.currentTarget.open && !sample && !list && !busy) lookup();
      }}
    >
      <summary>From connected accounts</summary>
      {sample ? (
        <>
          {suggestions.map((t) => (
            <button
              key={t.url}
              className="lineCC"
              onClick={() => pick(t.url, t.title, t.provider)}
            >
              <span>
                {t.title} · Sample +<small>{t.provider}</small>
              </span>
            </button>
          ))}
          {Object.values(states).includes("Expired") && (
            <p>Expired connection · Reconnect to import tracks.</p>
          )}
        </>
      ) : (
        !!list?.length && (
          <form
            className="releaseBox joinForm"
            onSubmit={(e) => {
              e.preventDefault();
              const data = new FormData(e.currentTarget);
              lookup({
                connection_id: String(data.get("channel")),
                video_id: String(data.get("video")),
              });
            }}
          >
            <label>
              Connected channel
              <select name="channel">
                {list.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.external_id}
                  </option>
                ))}
              </select>
            </label>
            <label>
              YouTube video ID
              <input name="video" pattern={String.raw`[\w\-]{11}`} required />
            </label>
            <button disabled={busy}>Preview video</button>
          </form>
        )
      )}
      {(sample ? !suggestions.length : list?.length === 0) && (
        <p>No connected accounts.</p>
      )}
      {busy && <Loading label="Checking channel…" />}
      {error && <p role="alert">{error}</p>}
      <Link href="/account/platforms" className="lineCC">
        Manage connections ›
      </Link>
    </details>
  );
}
