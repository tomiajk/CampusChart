import { Cases } from "../../../features/moderation/cases";
import { uuid } from "../../../lib/charts";
export const metadata = {
  title: "Reports and appeals",
  robots: { index: false },
};
export const dynamic = "force-dynamic";
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const query = await searchParams;
  const mode = (["report", "appeal", "music"] as const).find(
    (key) => query[key] !== undefined,
  );
  const id = mode ? uuid.safeParse(query[mode]).data : undefined;
  if (mode && !id) return <p>Invalid case reference.</p>;
  return (
    <Cases
      key={mode + ":" + id}
      sample={!process.env.CC_API_ORIGIN}
      mode={mode}
      id={id}
    />
  );
}
