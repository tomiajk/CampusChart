import { Editorial } from "../../../features/staff/editorial";
export const dynamic = "force-dynamic";
export const metadata = {
  title: "Staff · Editorial",
  robots: { index: false, follow: false },
};
export default function Page() {
  return <Editorial sample={!process.env.CC_API_ORIGIN} />;
}
