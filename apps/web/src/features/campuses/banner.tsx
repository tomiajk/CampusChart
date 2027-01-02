import { School as SchoolIcon } from "lucide-react";
import type { School } from "./model";
export function Banner({
  school,
  compact = false,
}: {
  school: School;
  compact?: boolean;
}) {
  // Keep a campus recognisable across filtering, pagination and deep links.
  const seed = Array.from(school.initials + school.name).reduce(
    (hash, letter) => (Math.imul(hash, 31) + letter.charCodeAt(0)) >>> 0, 7,
  );
  const palette = ["#173e36","#392551","#162f56","#632b39","#174759","#4c3628","#303969","#4b3048"];
  const phase = (seed % 997) / 127;
  const Heading = compact ? "h2" : "h1";
  return (
    <div
      className={"campusBanner" + (compact ? " compact" : "")}
      data-school={school.initials}
      style={{backgroundColor: palette[seed % palette.length]}}
    >
      <div>
        <span>
          <SchoolIcon size={17} aria-hidden />
          Campus charts
        </span>
        <Heading>{school.initials}</Heading>
        <p>{school.name}</p>
      </div>
      <svg aria-hidden viewBox="0 0 455 180">
        {Array.from({ length: 51 }, (_, n) => {
          const h =
            10 +
            Math.abs(Math.sin(n * (0.21 + seed % 21 / 100) + phase) * Math.cos(n * (0.08 + seed % 13 / 100) + phase)) *
              165;
          return (
            <rect
              key={n}
              x={n * 9}
              y={90 - h / 2}
              width={5}
              height={h}
              rx={2.5}
            />
          );
        })}
      </svg>
    </div>
  );
}
