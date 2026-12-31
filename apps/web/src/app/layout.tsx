import { cookies } from "next/headers";
import { AccountEntry } from "../features/account/entry";
import { Navigation } from "../components/navigation";
import { RegisterWorker } from "../features/charts/offline";
import Link from "next/link";
import { ChartNoAxesColumn } from "lucide-react";
import "../styles/global.css";
import "../styles/analytics.css";
import "../styles/platforms.css";
import "../styles/song-links.css";
import "../styles/moderation.css";
import "../styles/staff.css";
import "../styles/administration.css";
import "../styles/notifications.css";
import "../styles/accessibility.css";
export const metadata = {
  icons: { apple: "/chart-192.png" },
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
              <ChartNoAxesColumn strokeWidth={4} aria-hidden />
              CampusCharts
            </Link>
            <Navigation />
            <AccountEntry sample={sample} session={session} />
          </div>
        </header>
        <RegisterWorker />
        <main className="wrap" id="content" tabIndex={-1}>
          {children}
        </main>
      </body>
    </html>
  );
}
