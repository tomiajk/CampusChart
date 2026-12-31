import { Submissions } from "../../../features/staff/submissions";
export const dynamic = "force-dynamic";
export const metadata = {
  title: "Staff · Music submissions",
  robots: { index: false, follow: false },
};
export default function Page() {
  return <Submissions sample={!process.env.CC_API_ORIGIN} />;
}
