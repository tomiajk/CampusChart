import { Loading } from "../../components/loading";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { z } from "zod";
import { AccountError, request } from "../../services/account";
import { claim, preview, type Claim, type DemoSong } from "./model";
import { catalogue, destination, storeSong } from "./preview";
import { ProviderReport, VideoStats } from "./statistics";
import { Connections } from "./connections";
import { useProviderAccess } from "../platforms/use-provider-access";
import { VersionCard, Declaration, type Action } from "./version-card";

type Proposal = z.infer<typeof preview> & {
  sampleTitle?: string;
  videoTitle?: string;
};
export function Versions({
  id,
  local,
  change,
  suggest,
}: {
  id?: string;
  local?: Claim[];
  change: (rows: Claim[]) => void;
  suggest?: (title: string) => void;
}) {
  const router = useRouter();
  const [reportVersion, invalidate] = useState(0);
  const { canImport, statistics, manual, reports } = useProviderAccess(!!local);
  const [rows, set] = useState<Claim[]>([]);
  const [offset, page] = useState(0);
  const [reload, refresh] = useState(0);
  const [error, warn] = useState("");
  const [busy, wait] = useState(false);
  const [open, show] = useState(!id);
  const [proposal, offer] = useState<Proposal>();
  const [matches, choices] = useState<DemoSong[]>([]);
  const [duplicate, found] = useState<DemoSong>();
  const path = "me/songs/" + id + "/links";
  const list = local ?? rows;
  const [loading, loadingRows] = useState(!local);

  useEffect(() => {
    if (local || !id) return;
    let active = true;
    loadingRows(true);
    set([]);
    request(path + "?offset=" + offset)
      .then((data) => {
        if (active) set(claim.array().parse(data));
      })
      .catch(() => {
        if (active) warn("Version links unavailable.");
      })
      .finally(() => {
        if (active) loadingRows(false);
      });
    return () => {
      active = false;
    };
  }, [id, path, offset, local, reload]);

  async function inspect(url: string, title?: string, provider?: string) {
    if (busy) return;
    wait(true);
    warn("");
    found(undefined);
    try {
      const result: Proposal = local
        ? {
            claim_id: crypto.randomUUID(),
            destination: provider ? { provider, url } : destination(url),
            sampleTitle: title,
          }
        : preview.parse(await request(path + "/preview", "POST", { url }));
      if (local) {
        const songs = catalogue();
        const other = songs.find((s) =>
          s.links.some((l) => l.url === result.destination.url),
        );
        if (other) {
          found(other);
          return;
        }
        choices(!id && list.length ? [] : songs);
      }
      if (
        list.some(
          (l) => l.url === result.destination.url && l.state !== "revoked",
        )
      ) {
        warn("This version is already linked.");
        return;
      }
      offer(local ? result : { ...result, videoTitle: title });
    } catch (e) {
      warn(
        e instanceof AccountError && e.status !== 422
          ? e.message
          : "Use a full HTTPS track or video URL. Artist pages and playlists cannot be linked.",
      );
    } finally {
      wait(false);
    }
  }

  function done() {
    offer(undefined);
    show(!id);
    warn("");
    found(undefined);
    if (!local) {
      page(0);
      refresh((n) => n + 1);
    }
  }
  function failed(e: unknown) {
    warn(
      e instanceof AccountError && e.status === 409
        ? "This preview expired or the claim changed. Refresh versions and try again."
        : "Could not update this version. Check ownership and reload before retrying.",
    );
  }
  async function submit(target: string) {
    if (!proposal || busy) return;
    wait(true);
    try {
      if (local) {
        const item: Claim = {
          id: proposal.claim_id,
          ...proposal.destination,
          state: proposal.sampleTitle ? "confirmed" : "pending",
          version: 1,
        };
        if (target && target !== id) {
          // Match against the version the artist inspected, even if another tab edited it.
          const song = matches.find((s) => s.id === target);
          if (!song) throw Error();
          storeSong(
            {
              ...song,
              links: [...song.links, item],
              version: song.version + 1,
            },
            song.version,
          );
          router.push("/account/studio/" + target);
        } else {
          change([...local, item]);
          if (proposal.sampleTitle) suggest?.(proposal.sampleTitle);
        }
      } else
        await request(path, "POST", {
          claim_id: proposal.claim_id,
          declaration: true,
        });
      done();
    } catch (e) {
      failed(e);
    } finally {
      wait(false);
    }
  }
  async function update(item: Claim, action: Action, evidence?: string) {
    wait(true);
    try {
      if (local) {
        if (action === "unlink") change(local.filter((l) => l.id !== item.id));
        else
          change(
            local.map((l) =>
              action === "prefer"
                ? { ...l, preferred: l.id === item.id }
                : l.id === item.id
                  ? { ...l, state: "confirmed" }
                  : l,
            ),
          );
      } else if (action === "evidence") {
        await request(path, "POST", {
          claim_id: item.id,
          version: item.version,
          declaration: true,
          evidence,
        });
      } else {
        const prefer = action === "prefer";
        await request(
          "me/links/" + item.id + (prefer ? "/prefer" : ""),
          prefer ? "POST" : "DELETE",
          { version: item.version },
        );
      }
      done();
      return true;
    } catch (e) {
      failed(e);
      return false;
    } finally {
      wait(false);
    }
  }
  return (
    <section className="songLinksCC">
      <div className="studioTop">
        <h2>{id ? "Platform versions" : "Link a track"}</h2>
        {id && (
          <button
            className="dashButton"
            disabled={busy}
            onClick={() => {
              show(!open);
              offer(undefined);
              found(undefined);
              warn("");
            }}
          >
            {open ? "Cancel" : "＋ Link version"}
          </button>
        )}
      </div>
      <p>
        Platform statistics do not affect chart positions. Ownership and release
        approval are separate.
      </p>
      {id && (
        <Link className="lineCC" href="/account/platforms">
          Connections ›
        </Link>
      )}
      {open &&
        (!proposal ? (
          <>
            <form
              className="joinForm releaseBox"
              onSubmit={(e) => {
                e.preventDefault();
                inspect(
                  String(new FormData(e.currentTarget).get("url")).trim(),
                );
              }}
            >
              <label>
                Paste a song or video link
                <input
                  name="url"
                  type="url"
                  required
                  maxLength={2048}
                  placeholder="https://…"
                />
              </label>
              <small>
                Use a full track URL from Spotify, Apple Music, YouTube,
                SoundCloud or Audiomack.
              </small>
              <button disabled={busy}>Preview link</button>
            </form>
            {canImport && <Connections sample={!!local} pick={inspect} />}
            {duplicate && (
              <div className="releaseBox">
                <h3>Already linked</h3>
                <p>This version belongs to {duplicate.metadata.title}.</p>
                <Link
                  className="dashButton"
                  href={"/account/studio/" + duplicate.id}
                >
                  View song
                </Link>
              </div>
            )}
          </>
        ) : (
          <form
            className="joinForm releaseBox"
            onSubmit={(e) => {
              e.preventDefault();
              submit(
                String(new FormData(e.currentTarget).get("song") ?? id ?? ""),
              );
            }}
          >
            <h2>Preview match</h2>
            <strong>{proposal.destination.provider}</strong>
            {proposal.videoTitle && (
              <p>Connected video · {proposal.videoTitle}</p>
            )}
            <p>{proposal.destination.url}</p>
            {proposal.sampleTitle ? (
              <p>Sample account match · {proposal.sampleTitle}</p>
            ) : (
              <p>
                Ownership not verified. Check the recording and attribution
                before submitting.
              </p>
            )}
            {local ? (
              <label>
                CampusCharts song
                <select
                  name="song"
                  defaultValue={
                    id ??
                    matches.find(
                      (s) =>
                        s.metadata.title?.toLowerCase() ===
                        proposal.sampleTitle?.toLowerCase(),
                    )?.id ??
                    ""
                  }
                >
                  {!id && <option value="">Create new song</option>}
                  {matches.map((s, i) => (
                    <option value={s.id} key={s.id}>
                      {s.metadata.title || "Song " + (i + 1)}
                    </option>
                  ))}
                </select>
              </label>
            ) : (
              <p>
                {proposal.song_title} · {proposal.artist} ·{" "}
                {proposal.version_type}
              </p>
            )}
            {!proposal.sampleTitle && <Declaration />}
            <button disabled={busy}>
              {proposal.sampleTitle ? "Confirm link" : "Link version"}
            </button>
            <button
              className="textButton"
              disabled={busy}
              type="button"
              onClick={() => offer(undefined)}
            >
              Change link
            </button>
          </form>
        ))}
      {error && <p role="alert">{error}</p>}
      {id && !local && (
        <button className="dashButton" disabled={busy} onClick={done}>
          Refresh versions
        </button>
      )}
      {loading && <Loading label="Loading platform versions…" />}
      {id && !loading && !error && !list.length && offset === 0 && (
        <p>
          No versions linked yet.{" "}
          {canImport
            ? "Add a song link or import a track."
            : "Add a song link."}
        </p>
      )}
      {id && reports && statistics && (
        <ProviderReport key={id + ":" + reportVersion + ":" + reload} id={id} />
      )}
      {list.map((l) => (
        <VersionCard
          key={l.id}
          item={l}
          sample={!!local}
          busy={busy}
          update={(action, evidence) => update(l, action, evidence)}
        >
          {!local && l.provider === "youtube" && l.state === "confirmed" && (
            <VideoStats
              id={l.id}
              enabled={statistics}
              manual={manual}
              changed={() => invalidate((n) => n + 1)}
            />
          )}
        </VersionCard>
      ))}
      {!local && offset > 0 && (
        <button className="dashButton" onClick={() => page(offset - 50)}>
          Previous versions
        </button>
      )}
      {!local && rows.length === 50 && (
        <button className="dashButton" onClick={() => page(offset + 50)}>
          More versions
        </button>
      )}
    </section>
  );
}
