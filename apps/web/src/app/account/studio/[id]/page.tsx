import { Studio } from "../../../../features/studio/studio";
export const dynamic = "force-dynamic";
export const metadata = { title: "Artist studio", robots: { index: false } };
export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <Studio sample={!process.env.CC_API_ORIGIN} key={id} id={id} />;
}
