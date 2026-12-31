import { Support } from "../../../features/staff/support";
export const dynamic = "force-dynamic";
export const metadata = {
  title: "Staff · Customer support",
  robots: { index: false, follow: false },
};
export default function Page() {
  return <Support sample={!process.env.CC_API_ORIGIN} />;
}
