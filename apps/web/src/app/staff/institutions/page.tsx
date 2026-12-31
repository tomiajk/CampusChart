import { Institutions } from "../../../features/staff/institutions";
export const dynamic = "force-dynamic";
export const metadata = {
  title: "Staff · Institutions",
  robots: { index: false, follow: false },
};
export default function Page() {
  return <Institutions connected={!!process.env.CC_API_ORIGIN} />;
}
