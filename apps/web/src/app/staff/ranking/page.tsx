import { Ranking } from "../../../features/staff/ranking";
export const dynamic = "force-dynamic";
export const metadata = {
  title: "Staff · Ranking simulations",
  robots: { index: false, follow: false },
};
export default function Page() {
  return <Ranking integrity={false} sample={!process.env.CC_API_ORIGIN} />;
}
