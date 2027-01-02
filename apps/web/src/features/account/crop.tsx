import { ZoomIn, ZoomOut, RotateCcw } from "lucide-react";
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
  const fingers = useRef(new Map<number, {x:number;y:number}>());
  const clamp = (value:number) => Math.max(0, Math.min(100, value));
  function drag(dx:number, dy:number) {
    if (!image || !canvas.current) return;
    const ratio = kind === "photo" ? 1 : 3;
    const h = Math.min(image.height, image.width / ratio) * 100 / zoom;
    const w = h * ratio;
    // Convert rendered pixels to a fraction of the available source overflow.
    const box = canvas.current.getBoundingClientRect();
    if(image.width > w) horizontal(v=>clamp(v - dx * 100 * w / box.width / (image.width-w)));
    if(image.height > h) vertical(v=>clamp(v - dy * 100 * h / box.height / (image.height-h)));
  }
  function distance(){
    const [a,b] = fingers.current.values();
    return b ? Math.hypot(a.x-b.x,a.y-b.y) : 0;
  }
  return (
    <div className="cropEditor">
      <small>Drag to frame. Pinch or use the zoom buttons. Arrow keys move the image.</small>
      {error && <p role="alert">{error}</p>}
      <canvas
        ref={canvas}
        className={kind}
        tabIndex={0}
        aria-label={kind + " crop preview"}
        onPointerDown={e=>{
          e.currentTarget.setPointerCapture(e.pointerId);
          fingers.current.set(e.pointerId,{x:e.clientX,y:e.clientY});
        }}
        onLostPointerCapture={e=>{fingers.current.delete(e.pointerId)}}
        onPointerMove={e=>{
          const last=fingers.current.get(e.pointerId);
          if(!last) return;
          const before=distance();
          fingers.current.set(e.pointerId,{x:e.clientX,y:e.clientY});
          if(before){
            const factor=distance()/before;
            scale(v=>Math.max(100,Math.min(300,v*factor)));
          } else drag(e.clientX-last.x,e.clientY-last.y);
        }}
        onKeyDown={e=>{
          const delta: Record<string,[number,number]>={ArrowLeft:[-8,0],ArrowRight:[8,0],ArrowUp:[0,-8],ArrowDown:[0,8]};
          if(delta[e.key]){e.preventDefault();drag(...delta[e.key])}
        }}
      />
      <div>
        <button type="button" aria-label="Zoom out" disabled={zoom<=100} onClick={()=>scale(Math.max(100,zoom-25))}><ZoomOut/></button>
        <button type="button" aria-label="Reset crop" onClick={()=>{scale(100);horizontal(50);vertical(50)}}><RotateCcw/></button>
        <button type="button" aria-label="Zoom in" disabled={zoom>=300} onClick={()=>scale(Math.min(300,zoom+25))}><ZoomIn/></button>
      </div>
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
