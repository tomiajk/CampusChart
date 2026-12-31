import { Inbox } from "../../../features/notifications/inbox";
export const dynamic = "force-dynamic";
export const metadata = { title: "Notifications", robots: { index: false } };
export default function Page() {
  return <Inbox sample={!process.env.CC_API_ORIGIN} />;
}
