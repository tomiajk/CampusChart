import { LinkReviews } from "../../../features/staff/link-reviews";
export const dynamic = "force-dynamic";
export const metadata = {
  title: "Staff · Platform ownership",
  robots: { index: false, follow: false },
};
export default function Page() {
  return <LinkReviews sample={!process.env.CC_API_ORIGIN} />;
}
