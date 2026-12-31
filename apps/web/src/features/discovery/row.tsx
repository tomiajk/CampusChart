import Link from "next/link";
import { ChevronRight, School, Music2, Mic2 } from "lucide-react";
import { Portrait } from "../../components/portrait";
import type { Item } from "./catalogue";
export function Row({
  item,
  from,
  newTab,
  onSelect,
}: {
  item: Item;
  from: string;
  newTab?: boolean;
  onSelect?: () => void;
}) {
  const Icon =
    item.kind === "artist" ? Mic2 : item.kind === "song" ? Music2 : School;
  const href =
    item.kind === "institution"
      ? "/campuses/" +
        encodeURIComponent(item.id) +
        "?from=" +
        encodeURIComponent(from)
      : item.kind === "genre"
        ? "/explore?" + item.kind + "=" + encodeURIComponent(item.id)
        : "/" +
          item.kind +
          "s/" +
          item.id +
          "?from=" +
          encodeURIComponent(from);
  return (
    <Link
      className={"discoverRow " + item.kind}
      target={newTab ? "_blank" : undefined}
      rel={newTab ? "noreferrer" : undefined}
      href={href}
      prefetch={false}
      onClick={onSelect}
    >
      {item.tile !== undefined ? (
        <Portrait tile={item.tile} />
      ) : (
        <Icon aria-hidden />
      )}
      <span>
        {item.name}
        {item.subtitle && <small>{item.subtitle}</small>}
      </span>
      <ChevronRight size={18} aria-hidden />
    </Link>
  );
}
