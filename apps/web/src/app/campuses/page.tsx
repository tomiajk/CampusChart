import Link from "next/link";
import { Search } from "lucide-react";
import { Banner } from "../../features/campuses/banner";
import { schools } from "../../features/campuses/sample";
import { fold } from "../../features/discovery/catalogue";
import { listCampuses } from "../../services/campuses";
export const metadata = { title: "Campuses" };
export const dynamic = "force-dynamic";
export default async function Campuses({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; cursor?: string }>;
}) {
  const query = await searchParams;
  const q = typeof query.q === "string" ? query.q.trim() : "";
  const cursor = typeof query.cursor === "string" ? query.cursor : "";
  const invalid =
    new TextEncoder().encode(q).length > 160 ||
    new TextEncoder().encode(cursor).length > 64;
  const result = invalid
    ? null
    : process.env.CC_API_ORIGIN
      ? await listCampuses(q, cursor)
      : {
          items: schools.filter((s) =>
            fold(s.initials + " " + s.name).includes(fold(q)),
          ),
          next_cursor: "",
        };
  const params = new URLSearchParams();
  if (q) params.set("q", q);
  if (cursor) params.set("cursor", cursor);
  const from = params.size
    ? "?from=" + encodeURIComponent("/campuses?" + params)
    : "";
  return (
    <div className="discover campuses">
      <div className="discoverHead">
        <h1>Campuses</h1>
        <form action="/campuses" role="search">
          <Search aria-hidden size={20} />
          <input
            key={q}
            name="q"
            type="search"
            aria-label="Search campuses"
            defaultValue={q}
            maxLength={160}
            placeholder="Campus name or initials"
          />
          <button>Search</button>
        </form>
      </div>
      <p>Explore weekly rankings and new releases by campus.</p>
      {(q || cursor) && <Link href="/campuses">← All campuses</Link>}
      {!result?.items.length ? (
        <section className="quiet" role="status">
          {invalid
            ? "Check the search or page link."
            : result
              ? "No campuses found."
              : "The campus directory is unavailable."}
        </section>
      ) : (
        <div className="schoolCards">
          {result.items.map((s) => (
            <Link key={s.id} href={"/campuses/" + s.id + from} prefetch={false}>
              <Banner school={s} compact />
            </Link>
          ))}
        </div>
      )}
      {result?.next_cursor && (
        <Link
          href={
            "/campuses?" +
            new URLSearchParams({ q, cursor: result.next_cursor })
          }
        >
          More campuses →
        </Link>
      )}
    </div>
  );
}
