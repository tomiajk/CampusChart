import { cookies } from "next/headers";
import { AccountEntry } from "../features/account/entry";
import { Navigation } from "../components/navigation";
import { LiveCharts } from "../features/charts/live";
import Link from "next/link";

import "../styles/global.css";
import "../styles/analytics.css";
import "../styles/platforms.css";
import "../styles/song-links.css";
import "../styles/moderation.css";
import "../styles/staff.css";
import "../styles/administration.css";
import "../styles/notifications.css";
import "../styles/accessibility.css";
import "../styles/record.css";
export const viewport = { themeColor: "#141417" };
export const metadata = {
  icons: { icon: "/chart-64.png", apple: "/chart-192.png" },
  title: {
    default: "CampusCharts · Music charts",
    template: "%s · CampusCharts",
  },
  description: "Explore Nigerian campus music rankings.",
};
export default async function Layout({
  children,
}: {
  children: React.ReactNode;
}) {
  const sample = !process.env.CC_API_ORIGIN;
  const session = !sample && (await cookies()).has("__Host-cc-access");
  return (
    <html lang="en">
      <body>
        <a className="skipLink" href="#content">
          Skip to content
        </a>
        <header>
          <div className="wrap flex items-center justify-between">
            <Link className="brand" href="/">
              <img src="/chart-192.png" alt="" width={40} height={40} />
              CampusCharts
            </Link>
            <Navigation sample={sample} session={session} />
            <AccountEntry sample={sample} session={session} />
          </div>
        </header>
        <LiveCharts />
        <main className="wrap" id="content" tabIndex={-1}>
          {process.env.CC_WEB_ORIGIN && process.env.CC_DEMO === "synthetic" && (
            <aside className="my-3 rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-950">
              <strong>Staging demo</strong> · Fictional charts. Use sample data only.{" "}
              <Link className="underline" href={session ? "/account" : "/sign-up"}>
                {session ? "My account" : "Try a demo account"}
              </Link>
            </aside>
          )}
          {children}
        </main>
      </body>
    </html>
  );
}
