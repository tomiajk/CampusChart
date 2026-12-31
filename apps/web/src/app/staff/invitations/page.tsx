import { Administration } from "../../../features/staff/administration";
export const dynamic = "force-dynamic";
export const metadata = {
  title: "Staff · Invitations",
  robots: { index: false, follow: false },
};
export default function Page() {
  return (
    <Administration view="Invitations" sample={!process.env.CC_API_ORIGIN} />
  );
}
