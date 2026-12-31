"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChartNoAxesColumn, Search, Heart, School } from "lucide-react";

export function Navigation() {
  const path = usePathname();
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
      ).map(([url, label, Icon]) => (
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
