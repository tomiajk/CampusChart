import Link from "next/link";
import { cookies } from "next/headers";
import { following } from "../../services/discovery";
import { Row } from "../../features/discovery/row";
import { PreviewFollowing } from "../../features/discovery/following";
import { date } from "../../lib/charts";
export const dynamic = "force-dynamic";
export const metadata = { title: "Following", robots: { index: false } };
export default async function Following() {
  const feed = process.env.CC_API_ORIGIN
    ? await following((await cookies()).get("__Host-cc-access")?.value)
    : null;
  return (
    <div className="discover">
      <h1>Following</h1>
      {feed === null ? (
        <PreviewFollowing />
      ) : typeof feed === "string" || !feed.length ? (
        <section className="quiet">
          <p>
            {typeof feed === "string"
              ? feed
              : "No recent releases from your follows."}
          </p>
          <Link href="/explore">Explore music →</Link>
        </section>
      ) : (
        <section>
          <h2>Latest releases</h2>
          {feed.map((s) => (
            <Row
              key={s.id}
              from="/following"
              item={{
                kind: "song",
                id: s.id,
                name: s.name,
                subtitle: date(s.published_at),
              }}
            />
          ))}
        </section>
      )}
    </div>
  );
}
