import Link from "next/link";
import { publicMedals } from "../../services/medals";
import { sampleMedals } from "./sample";
import { campus } from "../charts/history";
import { Gallery } from "./gallery";
export async function Medals({
  kind,
  id,
  name,
  tile,
  track,
  context,
  offset = 0,
  all = false,
}: {
  kind: "artist" | "song";
  id: string;
  name: string;
  tile?: number;
  track: number | null;
  context: string;
  offset?: number;
  all?: boolean;
}) {
  const data =
    tile === undefined
      ? await publicMedals(kind, id, offset)
      : sampleMedals(tile, track);
  if (!data) return all ? <section>Medals are unavailable.</section> : null;
  const url = "/" + kind + "s/" + id + "/medals" + context;
  const page = (n: number) => url + (context ? "&" : "?") + "offset=" + n;
  const items = all
    ? data.items
    : [...data.items].sort((a, b) => (a.slot ?? 4) - (b.slot ?? 4)).slice(0, 3);
  return (
    <section className="awards">
      <div className="panelHeading">
        <h2>
          {all ? "All medals" : "Medals"} <small>{data.total}</small>
        </h2>
        {!all && (
          <Link href={url} prefetch={false}>
            See all ›
          </Link>
        )}
      </div>
      {items.length ? (
        <Gallery
          items={items}
          name={name}
          campus={tile === undefined ? undefined : campus(tile)}
        />
      ) : (
        <p>{offset ? "No medals on this page." : "No medals yet."}</p>
      )}
      {all && tile === undefined && (
        <nav aria-label="Medal pages" className="flex justify-between">
          {offset > 0 && <Link href={page(offset - 50)}>← Previous</Link>}
          {offset + 50 < data.total && (
            <Link href={page(offset + 50)}>More medals →</Link>
          )}
        </nav>
      )}
    </section>
  );
}
