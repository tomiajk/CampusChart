"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChartNoAxesColumn, Search, Heart, School } from "lucide-react";

import { useEffect, useState } from "react";
import { request } from "../services/account";

export function Navigation({ sample, session }: { sample: boolean; session: boolean }) {
  const path = usePathname();
  const [admin, setAdmin] = useState(session);
  const staff = path === "/staff" || path.startsWith("/staff/");
  useEffect(() => {
    if (sample) return;
    let current = true;
    async function check() {
      try {
        const data = await request("me/role") as { role: string };
        if (current) setAdmin(data.role === "admin");
      } catch {
        // Leave personal tabs hidden for a session whose role is unknown.
        if (current) setAdmin(session);
      }
    }
    if (session && !staff && path !== "/account") void check();
    else if (path === "/sign-in" || path === "/sign-up") setAdmin(false);
    function update(event: Event) {
      setAdmin((event as CustomEvent).detail === "admin");
    }
    window.addEventListener("cc:role", update);
    window.addEventListener("focus", check);
    return () => {
      current = false;
      window.removeEventListener("cc:role", update);
      window.removeEventListener("focus", check);
    };
  }, [session, path, sample, staff]);
  if (path === "/sign-in" || path === "/sign-up") return null;
  return (
    <nav aria-label="Main" className="mainNav">
      {(
        [
          ["/", "Charts", ChartNoAxesColumn],
          ["/explore", "Explore", Search],
          ["/following", "Following", Heart],
          ["/campuses", "Campuses", School],
        ] as const
      ).filter(([url]) => url === "/" || !(admin || staff)).map(([url, label, Icon]) => (
        <Link
          key={url}
          href={url}
          prefetch={false}
          aria-current={
            path === url ||
            (url === "/campuses" && path.startsWith("/campuses/")) ||
            (url === "/" && path.startsWith("/editions/"))
              ? "page"
              : undefined
          }
        >
          <Icon aria-hidden size={19} />
          {label}
        </Link>
      ))}
    </nav>
  );
}
