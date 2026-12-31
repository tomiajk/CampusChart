import { Staff } from "../../../../features/staff/staff";
export const dynamic = "force-dynamic";
export const metadata = {
  title: "Staff · Review",
  robots: { index: false, follow: false },
};
export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <Staff
      sample={!process.env.CC_API_ORIGIN}
      view="Review"
      id={(await params).id}
    />
  );
}
