import { StaffCharts } from "../../../../features/staff/charts";
export const dynamic = "force-dynamic";
export const metadata = {
  title: "Staff · Edition review",
  robots: { index: false, follow: false },
};
export default function Page() {
  return <StaffCharts review={true} sample={!process.env.CC_API_ORIGIN} />;
}
