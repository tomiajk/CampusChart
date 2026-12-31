import { Report } from "../moderation/report";
import { Medals } from "../medals/collection";
import { cookies } from "next/headers";
import { Destination, ShareLink, VisibleView } from "./activity";
import { pageOffset, read } from "../../services/charts";
import { selection, chartUrl } from "../charts/selection";
import Link from "next/link";
import { cache } from "react";
import { notFound } from "next/navigation";
import { ArrowUpRight, Music2, Mic2 } from "lucide-react";
import { Portrait } from "../../components/portrait";
import { artists, sample } from "../charts/sample";
import { date, uuid, points } from "../../lib/charts";
import { editionById } from "../../services/charts";
import { profile, type Profile } from "../../services/profiles";
import { Actions, History } from "./sample-controls";
import { ConnectedActions } from "./connected-actions";
import { songs, genre, bios, campus } from "./fixtures";

export type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ edition?: string; from?: string; offset?: string }>;
};
type Kind = "artist" | "song";
type Model = Profile & { tile?: number; track?: number | null };
const load = cache(async (kind: Kind, id: string): Promise<Model> => {
  if (process.env.CC_API_ORIGIN) return (await profile(kind, id)) ?? notFound();
  const match = /^sample-([0-8])(?:-([12]))?$/.exec(id);
  if (!match || (kind === "artist" && match[2])) notFound();
  const tile = Number(match[1]);
  const track = kind === "artist" ? null : Number(match[2] ?? 0);
  const artist = artists[tile];
  const title = track === null ? artist : songs[tile][track];
  const q = encodeURIComponent(track === null ? artist : artist + " " + title);
  return {
    tile,
    track,
    name: title,
    category: genre[tile],
    bio: track === null ? bios[tile] : undefined,
    artistName: artist,
    artistId: "sample-" + tile,
    credits: track === null ? undefined : [artist + " · Primary artist"],
    index: false,
    share: false,

    links: [
      ["Spotify", "https://open.spotify.com/search/" + q],
      ["Apple Music", "https://music.apple.com/ng/search?term=" + q],
    ],
  };
});
export async function metadataFor(kind: Kind, id: string) {
  const m = await load(kind, id);
  return {
    title: m.share || m.tile !== undefined ? m.name : "Artist profile",
    robots: { index: m.index },
    description: m.share ? m.bio : undefined,
  };
}
export async function Details({
  kind,
  params,
  searchParams,
}: Props & { kind: Kind }) {
  const { id } = await params;
  const { edition, from } = await searchParams;
  const [m, discovery] = await Promise.all([
    load(kind, id),
    process.env.CC_API_ORIGIN ? read("capabilities").catch(() => null) : null,
  ]);
  const flags = new Set<string>(
    Array.isArray(discovery?.capabilities) ? discovery.capabilities : [],
  );
  const signedIn =
    !!process.env.CC_API_ORIGIN && (await cookies()).has("__Host-cc-access");
  const { tile, track = null } = m;
  const chart =
    tile === undefined && edition && uuid.safeParse(edition).success
      ? await editionById(edition).catch(() => null)
      : null;
  const row =
    tile !== undefined
      ? sample(kind === "song").find((r) => r.tile === tile && !track)
      : chart?.kind === kind
        ? chart.entries.find((r) => r.id === id)
        : null;
  const context =
    tile !== undefined &&
    typeof from === "string" &&
    (from === "/" || from.startsWith("/?"))
      ? selection(new URLSearchParams(from.slice(1)))
      : null;
  const origin = context
    ? chartUrl(context)
    : typeof from === "string" &&
        (/^\/campuses\/[a-zA-Z0-9-]+(?:\?.*)?$/.test(from) ||
          from === "/following" ||
          from === "/account" ||
          from === "/explore" ||
          from.startsWith("/explore?"))
      ? from
      : null;
  // Send only the navigation category. Search terms and URLs stay out of reports.
  const surface =
    chart && row
      ? "charts"
      : origin === "/following"
        ? "following"
        : origin?.startsWith("/campuses/")
          ? "institution"
          : origin?.startsWith("/explore")
            ? new URLSearchParams(origin.split("?")[1]).get("q")?.trim()
              ? "search"
              : "explore"
            : "profile";
  const suffix = origin ? "?from=" + encodeURIComponent(origin) : "";
  const back =
    chart && row
      ? "/editions/" + chart.edition.id
      : tile !== undefined && kind === "song"
        ? "/?tab=songs"
        : "/";
  return (
    <article className="profile">
      <Link
        href={origin === "/account" ? "/account#library" : (origin ?? back)}
      >
        ← Back to{" "}
        {context
          ? "charts"
          : origin?.startsWith("/campuses/")
            ? "campus"
            : origin === "/following"
              ? "Following"
              : origin === "/account"
                ? "My library"
                : origin
                  ? "Explore"
                  : "charts"}
      </Link>
      <div className="columns">
        <div>
          {m.cover && flags.has("profiles.media") && (
            <>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={m.cover} alt="Artist cover" className="coverCC" />
            </>
          )}
          <div className="identity">
            {m.image &&
            flags.has(
              kind === "artist" ? "profiles.media" : "music.artwork",
            ) ? (
              <>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={m.image}
                  alt={kind === "artist" ? "Artist photo" : "Song artwork"}
                  width={96}
                  height={96}
                />
              </>
            ) : tile !== undefined ? (
              <Portrait tile={tile} />
            ) : kind === "artist" ? (
              <Mic2 />
            ) : (
              <Music2 />
            )}
            <div>
              <b>
                {kind} / {m.category}
              </b>
              <h1>{m.name}</h1>
              {tile !== undefined && campus(tile)}{" "}
              {row
                ? " · #" +
                  row.position +
                  (tile !== undefined
                    ? " nationwide this week"
                    : " in this edition")
                : tile !== undefined
                  ? " · Off chart"
                  : ""}
            </div>
          </div>
          {tile !== undefined ? (
            <Actions key={id} tile={tile} track={track} />
          ) : (
            <>
              {signedIn && flags.has("engagement.views") && (
                <VisibleView
                  surface={surface}
                  key={"view" + kind + id}
                  kind={kind}
                  id={id}
                />
              )}
              <ConnectedActions
                counts={
                  kind === "artist"
                    ? flags.has("engagement.artist_likes") ||
                      flags.has("engagement.artist_follows")
                    : flags.has("engagement.song_likes")
                }
                key={kind + id}
                kind={kind}
                id={id}
                signedIn={signedIn}
              />
              {m.share && flags.has("engagement.shares") && (
                <ShareLink
                  key={"share" + id}
                  kind={kind}
                  id={id}
                  signedIn={signedIn}
                />
              )}
            </>
          )}
          {m.bio && <p>{m.bio}</p>}
          {kind === "song" && m.artistName && (
            <Link className="related" href={"/artists/" + m.artistId + suffix}>
              {tile !== undefined && <Portrait tile={tile} />}
              <span>
                {m.artistName}
                <small>Artist profile</small>
              </span>
              <ArrowUpRight />
            </Link>
          )}
        </div>
        <div className="panels">
          {tile !== undefined && (
            <History
              initialPeriod={context?.period}
              initialOffset={context?.offset}
              initialLocal={
                context?.school === campus(tile) ||
                origin?.split("?")[0] === "/campuses/" + campus(tile)
              }
              key={id + origin}
              tile={tile}
              track={track}
            />
          )}
          {chart && row && (
            <section>
              <h2>Chart performance</h2>
              <Link href={back}>
                {chart.cadence} · {date(chart.edition.starts_at)} ·{" "}
                {points(row.units)} pts
              </Link>
              <p>
                Peak #{row.peak} · {row.appearances} appearances
              </p>
            </section>
          )}
          {!!m.credits?.length && (
            <section>
              <h2>Credits</h2>
              {m.credits.map((credit, i) => (
                <p key={i}>{credit}</p>
              ))}
            </section>
          )}
          <Medals
            kind={kind}
            id={id}
            name={m.name}
            tile={tile}
            track={track}
            context={medalContext({ edition, from })}
          />
          {tile !== undefined && (
            <section>
              <h2>
                {kind === "artist"
                  ? "Top charting songs"
                  : "More by " + artists[tile]}
              </h2>
              {songs[tile].map((title, j) =>
                j === track ? null : (
                  <Link
                    className="related"
                    key={j}
                    href={"/songs/sample-" + tile + (j ? "-" + j : "") + suffix}
                  >
                    <Portrait tile={tile} />
                    <span>
                      {title}
                      <small>
                        {artists[tile]} · {genre[tile]}
                      </small>
                    </span>
                    <ArrowUpRight />
                  </Link>
                ),
              )}
            </section>
          )}
          {!!m.links.length && (
            <section>
              <h2>
                {kind === "song" ? "Find this song" : "Find the discography"}
              </h2>
              {tile !== undefined && (
                <small>
                  Search by{" "}
                  {kind === "song" ? "artist and title" : "artist name"} on your
                  platform.
                </small>
              )}
              {m.links.map(([label, url], i) => (
                <Destination
                  key={i}
                  song={id}
                  url={url}
                  linkId={
                    signedIn &&
                    kind === "song" &&
                    flags.has("engagement.outbound_clicks")
                      ? m.recordings?.find((row) => row.url === url)?.id
                      : undefined
                  }
                >
                  {label}
                  <ArrowUpRight />
                </Destination>
              ))}
            </section>
          )}
          <Report
            recordings={m.recordings}
            kind={kind}
            target={id}
            label={
              kind === "song" && m.artistName
                ? m.name + " · " + m.artistName
                : m.name
            }
            sample={tile !== undefined}
          />
          <Link className="related" href="/account/cases">
            Reports and appeals ›
          </Link>
          {!chart &&
            !m.links.length &&
            !m.credits?.length &&
            tile === undefined && (
              <section>
                <h2>Artist profile</h2>
                <p>{m.category}</p>
              </section>
            )}
        </div>
      </div>
    </article>
  );
}

function medalContext({ edition, from }: { edition?: string; from?: string }) {
  if (uuid.safeParse(edition).success) return "?edition=" + edition;
  if (
    typeof from === "string" &&
    from.startsWith("/") &&
    !from.startsWith("//")
  )
    return "?from=" + encodeURIComponent(from);
  return "";
}
export async function MedalCollection({
  kind,
  params,
  searchParams,
}: Props & { kind: Kind }) {
  const { id } = await params;
  const query = await searchParams;
  const model = await load(kind, id);
  const context = medalContext(query);
  return (
    <article className="cabinet">
      <Link href={"/" + kind + "s/" + id + context}>← Back to {kind}</Link>
      <div className="flex items-center gap-4 my-6">
        {model.tile !== undefined && <Portrait tile={model.tile} />}
        <h1>{model.name}</h1>
      </div>
      <Medals
        all
        kind={kind}
        id={id}
        name={model.name}
        tile={model.tile}
        track={model.track ?? null}
        offset={pageOffset(query.offset)}
        context={context}
      />
    </article>
  );
}
