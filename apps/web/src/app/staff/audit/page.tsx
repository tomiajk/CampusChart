import { Administration } from "../../../features/staff/administration";
export const dynamic = "force-dynamic";
export const metadata = {
  title: "Staff · Audit logs",
  robots: { index: false, follow: false },
};
export default function Page() {
  return (
    <Administration view="Audit logs" sample={!process.env.CC_API_ORIGIN} />
  );
}
