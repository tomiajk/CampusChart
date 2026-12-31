import { Report } from "../moderation/report";
import { useState } from "react";
import { getDemo } from "../account/demo";
import { initial, platforms } from "../platforms/model";
import { tracks } from "./tracks";
import type { Claim } from "./model";

export type Action = "unlink" | "approve" | "prefer" | "evidence";
export function Declaration() {
  return (
    <label className="pick">
      <input required type="checkbox" />I have permission to link this recording
      and the attribution is accurate.
    </label>
  );
}

export function VersionCard({
  children,
  item,
  sample,
  busy,
  update,
}: {
  children?: React.ReactNode;
  item: Claim;
  sample: boolean;
  busy: boolean;
  update: (action: Action, evidence?: string) => Promise<boolean>;
}) {
  const [panel, show] = useState("");
  const track = sample ? tracks.find((t) => t.url === item.url) : undefined;
  const states: Record<string, string> = sample
    ? { ...initial, ...getDemo()?.connections }
    : {};
  const state = states[item.provider];
  const confirmed = item.state === "confirmed";
  const pending = item.state === "pending";
  const metrics = track && confirmed && state === "Connected";
  const labels =
    item.provider === "YouTube"
      ? ["Views", "Likes", "Comments"]
      : ["Plays", "Likes", "Reposts"];
  const platform = platforms.find(
    ([key, name]) =>
      key === item.provider ||
      name === item.provider ||
      (key === "youtube" && item.provider === "YouTube"),
  );
  async function act(action: Action, evidence?: string) {
    if (await update(action, evidence)) show("");
  }
  return (
    <article className="releaseBox versionCC">
      <div className={"providerCC " + (platform?.[0] ?? "")}>
        <h2>
          {platform && <b aria-hidden>{platform[2]}</b>}
          {platform?.[1] ?? item.provider}
        </h2>
      </div>
      <span className={"grantCC" + (confirmed ? " ok" : "")}>
        {pending
          ? "Ownership pending"
          : confirmed
            ? track
              ? "Sample account match"
              : "Ownership confirmed"
            : item.state.replaceAll("_", " ")}
      </span>
      {item.preferred && <b> · Preferred</b>}
      <p>{item.url}</p>
      {item.feedback && <p>Review feedback · {item.feedback}</p>}
      {children}
      {metrics ? (
        <>
          <dl>
            {labels.map((label, i) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{track.stats[i]}</dd>
              </div>
            ))}
          </dl>
          <small>Last updated · 16 Dec 2026, 10:30 WAT (sample)</small>
        </>
      ) : (
        sample &&
        confirmed && (
          <p>
            {state === "Expired"
              ? "Connection expired · Reconnect for stats"
              : state === "Disconnected"
                ? "Account disconnected"
                : ["Spotify", "Apple Music"].includes(item.provider)
                  ? "Link only · No public play or like counts"
                  : "Stats unavailable"}
          </p>
        )
      )}
      {item.state === "evidence_required" && !sample && (
        <form
          className="joinForm"
          onSubmit={(e) => {
            e.preventDefault();
            const evidence = String(
              new FormData(e.currentTarget).get("evidence"),
            ).trim();
            if (evidence) act("evidence", evidence);
          }}
        >
          <label>
            Private ownership evidence
            <input
              required
              name="evidence"
              maxLength={1000}
              pattern={String.raw`.*\S.*`}
            />
          </label>
          <Declaration />
          <button disabled={busy}>Resubmit for review</button>
        </form>
      )}
      {panel === "review" ? (
        <>
          <h3>Ownership review</h3>
          <p>
            Demo only. No platform or reviewer has checked this recording.
            Approval keeps the link without inventing statistics.
          </p>
          <button
            className="dashButton blackCC"
            disabled={busy}
            onClick={() => act("approve")}
          >
            Simulate approval
          </button>
        </>
      ) : panel === "remove" ? (
        <>
          <h3>Unlink this version?</h3>
          <p>
            The CampusCharts song and its other versions stay in your library.
          </p>
          <button
            className="dashButton blackCC"
            disabled={busy}
            onClick={() => act("unlink")}
          >
            Confirm unlink
          </button>
        </>
      ) : panel === "listen" ? (
        <p>Sample track · This fictional track has no audio.</p>
      ) : (
        <>
          {track ? (
            <button className="dashButton" onClick={() => show("listen")}>
              Listen · demo
            </button>
          ) : (
            /^https:\/\//.test(item.url) && (
              <a
                className="dashButton"
                target="_blank"
                rel="noopener noreferrer"
                href={item.url}
              >
                Listen ↗
              </a>
            )
          )}
          {sample && pending && (
            <button className="dashButton" onClick={() => show("review")}>
              Preview ownership review
            </button>
          )}
          {confirmed && !item.preferred && (
            <button
              className="dashButton"
              disabled={busy}
              onClick={() => act("prefer")}
            >
              Make preferred
            </button>
          )}
          {item.state !== "revoked" && (
            <button
              className="dashButton"
              disabled={busy}
              onClick={() => show("remove")}
            >
              Unlink
            </button>
          )}
        </>
      )}
      {panel && (
        <button className="dashButton" disabled={busy} onClick={() => show("")}>
          Cancel
        </button>
      )}
      {item.state !== "revoked" && (
        <Report kind="link" target={item.id} label={item.url} sample={sample} />
      )}
    </article>
  );
}
