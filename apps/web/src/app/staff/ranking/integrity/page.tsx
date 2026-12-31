import { Ranking } from "../../../../features/staff/ranking";
export const dynamic = "force-dynamic";
export const metadata = {
  title: "Staff · Ranking integrity",
  robots: { index: false, follow: false },
};
export default function Page() {
  return <Ranking integrity={true} sample={!process.env.CC_API_ORIGIN} />;
}
