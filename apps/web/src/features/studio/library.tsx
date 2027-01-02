"use client";
import { Loading } from "../../components/loading";
import Link from "next/link";
import { Disc3 } from "lucide-react";
import { useState, useEffect } from "react";
import { z } from "zod";
import { request } from "../../services/account";
import { detail, summary, status, type DemoSong } from "./model";

import { catalogue } from "./preview";

export const root = "/account/studio";
export function PublicReleases() {
  let list: DemoSong[];
  try {
    list = catalogue();
  } catch {
    return null;
  }
  const rows = list
    .filter((s) => s.approved && !s.archived)
    .sort((a, b) =>
      (b.approved?.release_date || "").localeCompare(
        a.approved?.release_date || "",
      ),
    );
  return (
    <>
      <h2>Releases</h2>
      {rows.map((s) => (
        <div key={s.id} className="lineCC">
          <span>
            {s.approved?.title}
            <small>
              {s.approved?.release_date} ·{" "}
              {s.approved?.explicit ? "Explicit" : "Clean"}
            </small>
            {s.links
              .filter((l) => l.state === "confirmed")
              .map((l) => (
                <small key={l.id}>{l.provider}</small>
              ))}
          </span>
        </div>
      ))}
    </>
  );
}
function OwnerRow({
  item,
  index,
}: {
  item: z.infer<typeof summary>;
  index: number;
}) {
  const [song, load] = useState<z.infer<typeof detail>>();
  useEffect(() => {
    let active = true;
    // The owner list omits private titles and review states. Resolve only the visible page.
    request("me/songs/" + item.id)
      .then((v) => {
        const data = detail.parse(v);
        if (active && data.id === item.id) load(data);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [item.id]);
  return (
    <Link href={root + "/" + item.id} className="lineCC">
      <Disc3 />
      <span>
        {song?.metadata.title || "Song " + index}
        <small>
          {song
            ? status(song)
            : item.archived
              ? "Archived"
              : item.published === item.head
                ? "Published"
                : "Open for details"}{" "}
          · v{song?.head ?? item.head}
        </small>
      </span>
      ›
    </Link>
  );
}
export function Library({ sample }: { sample: boolean }) {
  const [offset, move] = useState(0);
  const [revision, refresh] = useState(0);
  const [list, set] = useState<(z.infer<typeof summary> | DemoSong)[] | null>();
  useEffect(() => {
    let active = true;
    if (sample) {
      try {
        set(catalogue());
      } catch {
        set(null);
      }
      return;
    }
    request("me/songs?offset=" + offset)
      .then((data) => {
        if (active) set(summary.array().parse(data).slice(0, 6));
      })
      .catch(() => {
        if (active) set(null);
      });
    return () => {
      active = false;
    };
  }, [sample, offset, revision]);
  function page(i: number) {
    set(undefined);
    move(i);
  }
  return (
    <>
      <div className="studioTop">
        <h2>My music</h2>
        <Link href={root + "/new"} className="dashButton blackCC">
          ＋ Add song
        </Link>
      </div>
      {sample && <small>Artist demo · Sample data</small>}
      <Link className="lineCC" href="/account/platforms">
        <span>
          {sample ? "Connect platforms" : "Artist platform links"}
          <small>{sample ? "Manage optional account access" : "Manage links on your public artist profile"}</small>
        </span>
        ›
      </Link>
      {sample ? (
        <Link className="lineCC" href={root + "/new"}>
          Link a track ›
        </Link>
      ) : list?.length ? (
        <p>Choose a song below to manage its platform versions.</p>
      ) : null}
      {list === null ? (
        <p role="alert">
          Music unavailable.{" "}
          <button className="dashButton" onClick={() => {
            set(undefined);
            refresh((n) => n + 1);
          }}>Retry song list</button>
        </p>
      ) : !list ? (
        <Loading label="Loading…" />
      ) : list.length ? (
        list.slice(0, sample ? list.length : 5).map((s, i) =>
          !("metadata" in s) ? (
            <OwnerRow key={s.id} item={s} index={offset + i + 1} />
          ) : (
            <Link key={s.id} href={root + "/" + s.id} className="lineCC">
              <Disc3 />
              <span>
                {s.metadata.title}
                <small>
                  {status(s)} ·{" "}
                  {s.links.length ? s.links.length + " linked" : "No links yet"}
                </small>
              </span>
              ›
            </Link>
          ),
        )
      ) : (
        <p>{offset || sample ? "No releases on this page." : "Add your first song and save its details to link platform versions."}</p>
      )}
      {!sample && offset > 0 && (
        <button className="dashButton" onClick={() => page(offset - 5)}>
          Previous
        </button>
      )}
      {!sample && list?.length === 6 && (
        <button className="dashButton" onClick={() => page(offset + 5)}>
          Next
        </button>
      )}
    </>
  );
}
