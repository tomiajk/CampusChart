import { Studio } from "../../../features/studio/studio";
export const dynamic = "force-dynamic";
export const metadata = { title: "Artist studio", robots: { index: false } };
export default async function Page() {
  return <Studio sample={!process.env.CC_API_ORIGIN} />;
}
