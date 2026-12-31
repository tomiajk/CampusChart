"use client";
import { useEffect, useRef, useState } from "react";
import { MedalArt } from "./art";
import type { Medal } from "./model";

const themes = [
  ["Vinyl", "#191815", "#fff7e7", "#f95b16"],
  ["Sunburst", "#ff6730", "#20130e", "#ffb282"],
  ["Lilac", "#eee8ff", "#291845", "#b9a2f9"],
];
async function png(svg: SVGSVGElement) {
  const image = new Image();
  image.src =
    "data:image/svg+xml;charset=utf-8," +
    encodeURIComponent(new XMLSerializer().serializeToString(svg));
  await image.decode();
  const canvas = document.createElement("canvas");
  canvas.width = 1080;
  canvas.height = 1350;
  const context = canvas.getContext("2d");
  if (!context) throw Error("Canvas unavailable");
  context.drawImage(image, 0, 0);
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, "image/png"),
  );
  if (!blob) throw Error("PNG unavailable");
  return new File([blob], "CampusCharts-medal.png", { type: "image/png" });
}
function save(file: File) {
  const url = URL.createObjectURL(file);
  const link = document.createElement("a");
  link.href = url;
  link.download = file.name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 3000);
}
export function ShareCard({
  medal,
  name,
  campus,
}: {
  medal: Medal;
  name: string;
  campus: string;
}) {
  const [style, change] = useState(0);
  const [, bg, ink, accent] = themes[style];
  const art = useRef<SVGSVGElement>(null);
  const [file, ready] = useState<File | null>(null);
  const [status, say] = useState("");
  // Prepare before the gesture so the native picker retains transient activation.
  useEffect(() => {
    let active = true;
    png(art.current!)
      .then((value) => {
        if (active) ready(value);
      })
      .catch(() => {
        if (active) say("Could not prepare the image. Try another style.");
      });
    return () => {
      active = false;
    };
  }, [style]);
  async function share() {
    if (!file) return;
    const data = { files: [file] };
    try {
      if (navigator.canShare?.(data)) {
        await navigator.share(data);
        return;
      }
    } catch (error) {
      if (error instanceof Error && error.name === "AbortError") return;
    }
    save(file);
    say(
      "Sharing is unavailable here. Share the downloaded image from your device.",
    );
  }
  return (
    <div className="shareCard">
      <svg
        ref={art}
        aria-label="Medal card preview"
        role="img"
        viewBox="0 0 400 500"
        width="1080"
        height="1350"
        fontFamily="Arial,sans-serif"
        textAnchor="middle"
        fill={ink}
      >
        <rect width="400" height="500" fill={bg} />
        {style === 0 ? (
          Array.from({ length: 12 }, (_, i) => (
            <circle
              key={i}
              cx="200"
              cy="200"
              r={105 + i * 8}
              fill="none"
              stroke={accent}
              opacity={0.6 - i * 0.05}
            />
          ))
        ) : style === 1 ? (
          Array.from({ length: 28 }, (_, i) => (
            <path
              key={i}
              d="M200 200L182 40H218Z"
              fill={accent}
              transform={"rotate(" + (i * 360) / 28 + " 200 200)"}
            />
          ))
        ) : (
          <path
            d="M-50 80Q180 320 450 70M-50 280Q220 60 450 320"
            stroke={accent}
            strokeWidth="70"
            fill="none"
          />
        )}
        <text x="200" y="43" fontWeight="900" fontSize="22" letterSpacing="-1">
          CampusCharts
        </text>
        <svg width="196" height="196" x="102" y="102">
          <MedalArt design={medal.design} />
        </svg>
        <rect y="316" width="400" height="184" fill={bg} />
        <text
          x="200"
          y="359"
          fontSize="29"
          fontWeight="bold"
          letterSpacing="-1"
        >
          {medal.title}
        </text>
        <text
          x="200"
          y="400"
          fontSize={name.length > 20 ? 18 : 23}
          fontWeight="bold"
        >
          {name}
        </text>
        <text x="200" y="447" fontSize="13" letterSpacing="2">
          {campus} / 2026
        </text>
        <text x="200" y="476" fontSize="11" letterSpacing="2">
          SAMPLE DATA
        </text>
      </svg>
      <div className="periodChoices">
        {themes.map(([title], i) => (
          <button
            key={title}
            aria-pressed={i === style}
            onClick={() => {
              if (i !== style) {
                ready(null);
                say("");
                change(i);
              }
            }}
          >
            {title}
          </button>
        ))}
      </div>
      <div className="periodChoices">
        <button className="apply" disabled={!file} onClick={share}>
          Share
        </button>
        <button disabled={!file} onClick={() => file && save(file)}>
          Save PNG
        </button>
      </div>
      <small role="status">{status || (!file ? "Preparing image…" : "")}</small>
    </div>
  );
}
