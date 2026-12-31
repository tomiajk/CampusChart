import { AnalyticsPage } from "../../../../features/analytics/report";
export const dynamic = "force-dynamic";
export const metadata = { title: "Song analytics", robots: { index: false } };
export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ period?: string }>;
}) {
  const { id } = await params;
  const { period } = await searchParams;
  const range = period === "7d" || period === "12w" ? period : "28d";
  return (
    <AnalyticsPage
      sample={!process.env.CC_API_ORIGIN}
      key={id + range}
      id={id}
      period={range}
    />
  );
}
