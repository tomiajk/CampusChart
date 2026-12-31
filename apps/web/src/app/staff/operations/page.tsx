import { Operations } from "../../../features/staff/operations";
export const dynamic = "force-dynamic";
export const metadata = {
  title: "Staff · Operations",
  robots: { index: false, follow: false },
};
export default function Page() {
  return <Operations view="Operations" sample={!process.env.CC_API_ORIGIN} />;
}
