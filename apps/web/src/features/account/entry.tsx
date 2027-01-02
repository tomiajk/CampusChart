"use client";
import { useEffect } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { NotificationBell } from "../notifications/bell";
import { ChartNoAxesColumn, UserRound } from "lucide-react";
import { useDemo } from "./demo";
export function AccountEntry({
  sample,
  session,
}: {
  sample: boolean;
  session: boolean;
}) {
  useEffect(() => {
    try {
      document.documentElement.classList.toggle(
        "quietCC",
        localStorage.getItem("cc.reduce") === "true",
      );
    } catch {}
  }, []);
  const active = useDemo(sample) || session;
  const path = usePathname();
  if (path === "/sign-in" || path === "/sign-up")
    return (
      <div className="accessTools">
        <Link href="/" className="browseCharts" aria-label="Browse charts" title="Browse charts">
          <ChartNoAxesColumn size={18} aria-hidden /><span>Browse charts</span>
        </Link>
      <nav className="accessNav" aria-label="Account access">
        <Link
          href="/sign-in"
          aria-current={path === "/sign-in" ? "page" : undefined}
        >
          Sign in
        </Link>
        <Link
          href="/sign-up"
          aria-current={path === "/sign-up" ? "page" : undefined}
        >
          Sign up
        </Link>
      </nav>
      </div>
    );
  return (
    <div className="accountEntry">
      <span>{sample ? "Sample data" : "Public charts"}</span>
      {active ? (
        <>
          <NotificationBell sample={sample} />
          <Link href="/account" prefetch={false}>
            <UserRound size={16} />
            Account
          </Link>
        </>
      ) : (
        <>
          <Link href="/sign-in">Sign in</Link>
          <Link className="register" href="/sign-up">
            Sign up
          </Link>
        </>
      )}
    </div>
  );
}
