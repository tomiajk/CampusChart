import { StaffCharts } from "../../../features/staff/charts";
export const dynamic = "force-dynamic";
export const metadata = {
  title: "Staff · Chart management",
  robots: { index: false, follow: false },
};
export default function Page() {
  return <StaffCharts review={false} sample={!process.env.CC_API_ORIGIN} />;
}
