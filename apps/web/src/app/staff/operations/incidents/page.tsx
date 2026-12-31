import { Operations } from "../../../../features/staff/operations";
export const dynamic = "force-dynamic";
export const metadata = {
  title: "Staff · Incidents",
  robots: { index: false, follow: false },
};
export default function Page() {
  return <Operations view="Incidents" sample={!process.env.CC_API_ORIGIN} />;
}
