import { Awards } from "../../../features/staff/awards";
export const dynamic = "force-dynamic";
export const metadata = {
  title: "Staff · Medals and awards",
  robots: { index: false, follow: false },
};
export default function Page() {
  return <Awards sample={!process.env.CC_API_ORIGIN} />;
}
