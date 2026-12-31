import { cookies } from "next/headers";
import { read } from "../../../services/charts";
import { ShareLink } from "../../../features/details/activity";
import Link from "next/link";
import { cache } from "react";
import { chartUrl } from "../../../features/charts/selection";
import { notFound, redirect } from "next/navigation";
import { Medal, ChevronRight } from "lucide-react";
import { campusHighlights } from "../../../services/campuses";
import { Banner } from "../../../features/campuses/banner";
import { Panel } from "../../../features/campuses/panel";
import { Champions } from "../../../features/campuses/champions";
import { preview, schools, label } from "../../../features/campuses/sample";
import { returnPath } from "../../../features/campuses/model";
import { editionCounts } from "../../../features/charts/history";

type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<{
    from?: string;
    period?: string;
    chart?: string;
    offset?: string;
  }>;
};
const load = cache(async (id: string) => {
  const result = process.env.CC_API_ORIGIN
    ? await campusHighlights(id)
    : preview(id);
  if (!result) notFound();
  return result;
});
export async function generateMetadata({ params }: Props) {
  const { school } = await load((await params).id);
  return {
    title: school.initials + " campus charts",
    description: "Music charts and releases from " + school.name,
  };
}
export default async function Campus({ params, searchParams }: Props) {
  const { id } = await params;
  const query = await searchParams;
  const {
    school,
    artists,
    songs,
    rising,
    releases,
    directory,
    spotlight,
    unavailable,
  } = await load(id);
  const sample = !process.env.CC_API_ORIGIN;
  const features = sample ? null : await read("capabilities").catch(() => null);
  const sharing =
    Array.isArray(features?.capabilities) &&
    features.capabilities.includes("engagement.shares");
  const back = returnPath(query.from);
  const path = "/campuses/" + id;
  const source = back === "/campuses" ? "" : "from=" + encodeURIComponent(back);
  const origin = path + (source ? "?" + source : "");
  const period = query.period === "2" ? 2 : query.period === "0" ? 0 : 1;
  const base = path + "?period=" + period + (source ? "&" + source : "");

  const chart =
    sample && (query.chart === "artist" || query.chart === "song")
      ? query.chart
      : null;
  const offset = Number(query.offset ?? 0);
  if (
    chart &&
    (!Number.isInteger(offset) || offset < 0 || offset >= editionCounts[period])
  )
    notFound();
  if (chart)
    redirect(chartUrl({ school: id, song: chart === "song", period, offset }));
  return (
    <article className="discover campuses">
      <div className="panelHeading">
        <Link href={back}>
          ← {back.startsWith("/explore") ? "Back to Explore" : "All campuses"}
        </Link>
        {sample && (
          <nav className="schoolSwitch" aria-label="Switch campus">
            {schools.map((s) => (
              <Link
                key={s.id}
                aria-current={id === s.id ? "page" : undefined}
                href={"/campuses/" + s.id + (source ? "?" + source : "")}
              >
                {s.initials}
              </Link>
            ))}
          </nav>
        )}
        <small>
          {sample
            ? label(0, 0)
            : school.state + " · Self-declared affiliations"}
        </small>
      </div>
      <Banner school={school} />
      {sharing && (
        <ShareLink
          kind="institution"
          id={id}
          signedIn={(await cookies()).has("__Host-cc-access")}
        />
      )}
      {unavailable ? (
        <section className="quiet">Campus highlights are unavailable.</section>
      ) : (
        <>
          <div className="discoverGrid">
            {[artists, songs].map((rows, i) => {
              const kind = i ? "song" : "artist";
              const official = rows.find((r) => r.edition)?.edition;
              return (
                <Panel
                  key={kind}
                  heading={i ? "Top songs" : "Top artists"}
                  from={origin}
                  rows={rows.slice(0, 3)}
                  full={
                    sample
                      ? chartUrl({
                          school: id,
                          song: kind === "song",
                          period: 0,
                          offset: 0,
                        })
                      : official
                        ? "/editions/" + official
                        : undefined
                  }
                />
              );
            })}
          </div>
          {spotlight && (
            <Link
              className="spotlight"
              href={
                "/artists/" +
                spotlight.artist.id +
                "?from=" +
                encodeURIComponent(origin)
              }
            >
              <Medal aria-hidden />
              <span>
                <small>Campus spotlight</small>
                {spotlight.artist.name} has spent {spotlight.wins}{" "}
                {spotlight.wins === 1 ? "week" : "weeks"} at #1 on the{" "}
                {school.initials} artist chart in the last 12 weeks.
              </span>
              <ChevronRight aria-hidden />
            </Link>
          )}
          <div className="discoverGrid">
            <Panel
              heading="Rising artists"
              description="Biggest gains on the nationwide artist chart this week"
              rows={rising}
              from={origin}
            />
            <Panel
              heading="New releases"
              description={"Latest music from " + school.initials}
              rows={releases}
              from={origin}
            />
          </div>
          {sample && <Champions code={id} base={base} period={period} />}
          {!!directory?.length && (
            <Panel heading="Campus artists" rows={directory} from={origin} />
          )}
        </>
      )}
    </article>
  );
}
