"use client";
import { Loading } from "../../components/loading";
import Link from "next/link";
import { Scene } from "../../components/scene";
import { sample, artists } from "../charts/sample";
import { movement, points } from "../../lib/charts";
import { Row } from "./row";
import { useFollowed } from "./library";
import { songs } from "../details/fixtures";
export function PreviewFollowing() {
  const follows = useFollowed(artists.length);
  const rows = sample(false).filter((row) => follows[row.tile!] === "1");
  return (
    <>
      <p>Weekly artist rankings</p>
      {!follows ? (
        <Loading label="Loading follows…" />
      ) : !rows.length ? (
        <Scene kind="following" title="Follow your favourite artists"
          action={<Link href="/explore">Explore artists →</Link>}>
          Follow artists from their profiles to see them here.
        </Scene>
      ) : (
        <div className="discoverGrid">
          <section>
            <h2>Artists you follow</h2>
            {rows.map((r) => (
              <div key={r.tile} className="ranked">
                <b>#{r.position}</b>
                <Row
                  from="/following"
                  item={{
                    kind: "artist",
                    id: "sample-" + r.tile,
                    name: r.name!,
                    tile: r.tile,
                    subtitle: r.subtitle + " · " + points(r.units) + " pts",
                  }}
                />
                <b className={r.movement}>{movement(r)}</b>
              </div>
            ))}
          </section>
          <section>
            <h2>Top songs</h2>
            {rows.map(({ tile: i }) => (
              <Row
                key={i}
                from="/following"
                item={{
                  kind: "song",
                  id: "sample-" + i,
                  name: songs[i!][0],
                  tile: i,
                  subtitle: artists[i!],
                }}
              />
            ))}
          </section>
        </div>
      )}
    </>
  );
}
