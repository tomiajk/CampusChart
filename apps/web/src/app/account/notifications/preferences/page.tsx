import { Preferences } from "../../../../features/notifications/preferences";
export const dynamic = "force-dynamic";
export const metadata = {
  title: "Notification preferences",
  robots: { index: false },
};
export default function Page() {
  return <Preferences sample={!process.env.CC_API_ORIGIN} />;
}
