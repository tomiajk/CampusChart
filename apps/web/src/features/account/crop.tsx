import { useEffect, useRef, useState } from "react";

// Only decode a newly selected local file. Keep the original upload
// until the owner explicitly applies a frame.
export function Crop({
  src,
  kind,
  apply,
}: {
  src: string;
  kind: "photo" | "cover";
  apply: (file: File) => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [image, load] = useState<HTMLImageElement>();
  const [zoom, scale] = useState(100);
  const [x, horizontal] = useState(50);
  const [y, vertical] = useState(50);
  const [error, warn] = useState("");
  useEffect(() => {
    const img = new Image();
    img.onload = () => load(img);
    img.onerror = () => warn("Could not preview this image.");
    img.src = src;
    return () => {
      img.onload = img.onerror = null;
    };
  }, [src]);
  useEffect(() => {
    const target = canvas.current;
    const ctx = target?.getContext("2d");
    if (!target || !ctx || !image) return;
    const ratio = kind === "photo" ? 1 : 3;
    const height = (Math.min(image.height, image.width / ratio) * 100) / zoom;
    const width = height * ratio;
    target.height = Math.max(
      1,
      Math.min(kind === "photo" ? 512 : 400, Math.round(height)),
    );
    target.width = target.height * ratio;
    ctx.fillStyle = "white";
    ctx.fillRect(0, 0, target.width, target.height);
    ctx.drawImage(
      image,
      ((image.width - width) * x) / 100,
      ((image.height - height) * y) / 100,
      width,
      height,
      0,
      0,
      target.width,
      target.height,
    );
  }, [image, x, y, zoom, kind]);
  return (
    <div>
      {error && <p role="alert">{error}</p>}
      <canvas
        ref={canvas}
        className="max-w-full mx-auto"
        aria-label={kind + " crop preview"}
      />
      {(
        [
          ["Zoom", zoom, scale],
          ["Horizontal position", x, horizontal],
          ["Vertical position", y, vertical],
        ] as const
      ).map(([name, value, update]) => (
        <label key={name}>
          {name}
          <input
            type="range"
            min={name === "Zoom" ? 100 : 0}
            max={name === "Zoom" ? 300 : 100}
            value={value}
            onChange={(e) => update(Number(e.target.value))}
          />
        </label>
      ))}
      <button
        type="button"
        className="secondary"
        disabled={!image}
        onClick={() => {
          const data = canvas.current?.toDataURL("image/jpeg", 0.9);
          if (!data) return;
          const bytes = Uint8Array.from(atob(data.split(",")[1]), (c) =>
            c.charCodeAt(0),
          );
          apply(new File([bytes], kind + ".jpg", { type: "image/jpeg" }));
        }}
      >
        Apply crop
      </button>
    </div>
  );
}
