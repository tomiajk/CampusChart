import { Staff } from "../../../features/staff/staff";
export const dynamic = "force-dynamic";
export const metadata = {
  title: "Staff · Cases",
  robots: { index: false, follow: false },
};
export default async function Page() {
  return <Staff sample={!process.env.CC_API_ORIGIN} view="Cases" />;
}
