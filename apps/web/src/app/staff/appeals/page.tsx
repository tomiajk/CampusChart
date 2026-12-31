import { Staff } from "../../../features/staff/staff";
export const dynamic = "force-dynamic";
export const metadata = {
  title: "Staff · Appeals",
  robots: { index: false, follow: false },
};
export default async function Page() {
  return <Staff sample={!process.env.CC_API_ORIGIN} view="Appeals" />;
}
