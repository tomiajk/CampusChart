import { Administration } from "../../../features/staff/administration";
export const dynamic = "force-dynamic";
export const metadata = {
  title: "Staff · Roles",
  robots: { index: false, follow: false },
};
export default function Page() {
  return <Administration view="Roles" sample={!process.env.CC_API_ORIGIN} />;
}
