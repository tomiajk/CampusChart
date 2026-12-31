import { AnalyticsPage } from "../../../features/analytics/report";
export const dynamic = "force-dynamic";
export const metadata = { title: "Artist analytics", robots: { index: false } };
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ period?: string }>;
}) {
  const { period } = await searchParams;
  const range = period === "7d" || period === "12w" ? period : "28d";
  return (
    <AnalyticsPage
      sample={!process.env.CC_API_ORIGIN}
      key={range}
      period={range}
    />
  );
}
