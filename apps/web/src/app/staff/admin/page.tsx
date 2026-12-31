import { Administration } from "../../../features/staff/administration";
export const dynamic = "force-dynamic";
export const metadata = {
  title: "Staff · Administration",
  robots: { index: false, follow: false },
};
export default function Page() {
  return (
    <Administration view="Administration" sample={!process.env.CC_API_ORIGIN} />
  );
}
