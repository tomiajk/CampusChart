import Preview from "../features/charts/preview";
import { Current } from "../features/charts/public";
import { latest, pageOffset } from "../services/charts";
import { listCampuses } from "../services/campuses";
export const dynamic = "force-dynamic";
export default async function Home({
  searchParams,
}: {
  searchParams: Promise<{ offset?: string }>;
}) {
  if (!process.env.CC_API_ORIGIN) return <Preview />;
  const offset = pageOffset((await searchParams).offset);
  const items = await latest(offset);
  if (!items)
    return (
      <>
        <h1>Latest charts</h1>
        <p>Current charts are disabled.</p>
      </>
    );
  const directory = items.some((i) => i.institution)
    ? await listCampuses("", "").catch(() => null)
    : null;
  const names = Object.fromEntries(
    (directory?.items ?? []).map((s) => [s.id, s.initials + " · " + s.name]),
  );
  return <Current items={items} offset={offset} names={names} />;
}
