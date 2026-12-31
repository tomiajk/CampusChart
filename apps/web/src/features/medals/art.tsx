import { useId } from "react";
const palettes = [
  ["#fff5ba", "#ffbe31", "#b15100", "#753100"],
  ["#fff7ac", "#ffcc48", "#bb7400", "#824500"],
  ["#fff", "#d6dfe9", "#8997ab", "#445467"],
  ["#ffdfb5", "#dc985e", "#985232", "#69341a"],
  ["#f4e7ff", "#c6a1ff", "#8650ce", "#502583"],
  ["#bcf7f0", "#54d5c1", "#198878", "#0a5049"],
];
export function MedalArt({ design: n }: { design: number }) {
  const id = "metal" + useId().replace(/[^a-z0-9]/gi, "");
  const [hi, mid, low, ink] = palettes[n];
  return (
    <svg
      viewBox="0 0 100 100"
      aria-hidden="true"
      className="metal"
      fontFamily="Arial,sans-serif"
    >
      <defs>
        <linearGradient id={id} x2=".85" y2="1">
          <stop stopColor={hi} />
          <stop offset=".45" stopColor={mid} />
          <stop offset=".6" stopColor={hi} />
          <stop offset="1" stopColor={low} />
        </linearGradient>
      </defs>
      <path
        fill={low}
        d="M32 56L17 91L34 86L43 98L54 62M68 56L83 91L66 86L57 98L46 62"
      />
      {n === 0 && (
        <path
          fill="#ffb21b"
          stroke="#ba6200"
          d="M50 1L60 11L74 8L78 22L92 26L89 41L99 51L87 61L87 75L71 76L61 89L50 81L39 89L29 76L13 75L13 61L1 51L11 41L8 26L22 22L26 8L40 11Z"
        />
      )}
      <circle cx="50" cy="44" r="35" fill={low} />
      <circle
        cx="50"
        cy="41"
        r="34"
        fill={"url(#" + id + ")"}
        stroke={low}
        strokeWidth="2"
      />
      <circle
        cx="50"
        cy="41"
        r="28"
        fill="none"
        stroke={low}
        strokeWidth="1.5"
      />
      <g fill={ink}>
        {n === 0 ? (
          <path d="M29 30L41 39L50 23L59 39L71 30L65 52H35ZM36 55H64V59H36Z" />
        ) : n === 4 ? (
          <path d="M50 19L57 34L74 36L61 48L64 64L50 56L36 64L39 48L26 36L43 34Z" />
        ) : (
          <text
            x="50"
            y="54"
            textAnchor="middle"
            fontSize="37"
            fontWeight="900"
          >
            {n === 5 ? 8 : n}
          </text>
        )}
      </g>
      {n === 0 && (
        <path
          fill="#fff9d1"
          d="M79 7L82 17L92 20L82 23L79 33L76 23L66 20L76 17ZM19 49L22 56L29 59L22 62L19 69L16 62L9 59L16 56Z"
        />
      )}
    </svg>
  );
}
