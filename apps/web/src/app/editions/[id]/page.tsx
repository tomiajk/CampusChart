import { cache } from "react";
import { notFound, redirect } from "next/navigation";
import Link from "next/link";
import Board from "../../../components/board";
import { PublicHistory } from "../../../features/charts/public";
import { published, archive, pageOffset } from "../../../services/charts";
import { date } from "../../../lib/charts";
import { OfflineCharts } from "../../../features/charts/offline";
type Props = {
  searchParams: Promise<{ archive?: string }>;
  params: Promise<{ id: string }>;
};
const load = cache(async (id: string) => {
  if (!process.env.CC_API_ORIGIN) notFound();
  const chart = await published(id);
  if (!chart) notFound();
  return chart;
});
export async function generateMetadata({ params }: Props) {
  const c = await load((await params).id);
  return {
    title: c.cadence + " " + c.kind + "s · " + date(c.edition.starts_at),
  };
}
export default async function Edition({ params, searchParams }: Props) {
  const c = await load((await params).id);
  const requested = (await searchParams).archive;
  const offset = pageOffset(requested);
  const records = c.edition.series
    ? await archive(c.edition.series, offset).catch(() => null)
    : null;
  const rows = records?.every(
    (item) =>
      item.kind === c.kind &&
      item.cadence === c.cadence &&
      item.institution === c.institution,
  )
    ? records
    : null;
  if (requested === "latest" && rows?.length)
    redirect("/editions/" + rows[0].id);
  return (
    <>
      <Link href="/">← Latest charts</Link>
      <h1 className="capitalize">
        {c.cadence} {c.kind}s
      </h1>
      <p>
        {c.institution ? "Campus " + c.institution : "Nationwide"} · From{" "}
        {date(c.edition.starts_at)} · Revision {c.edition.number}
      </p>
      {c.edition.reason && <p>Correction · {c.edition.reason}</p>}
      {rows && (
        <PublicHistory
          items={rows}
          id={c.edition.id}
          offset={offset}
          caption={c.cadence + " · " + c.kind + "s"}
        />
      )}
      {c.institution && (
        <Link href={"/campuses/" + c.institution}>Campus overview →</Link>
      )}
      <Board edition={c.edition.id} kind={c.kind} entries={c.entries} />
      <OfflineCharts
        snapshot={{
          path: "/editions/" + c.edition.id,
          title:
            c.cadence +
            " " +
            c.kind +
            "s · " +
            (c.institution ? "Campus " + c.institution : "Nationwide") +
            " · " +
            date(c.edition.starts_at) +
            " · Revision " +
            c.edition.number,
          entries: c.entries,
        }}
      />
    </>
  );
}
