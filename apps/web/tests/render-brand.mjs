// Lay out the original, uncropped brand artwork in square app icon viewports.
import { ImageResponse } from "next/og.js";
import { createElement as h } from "react";
import { readFileSync, writeFileSync } from "node:fs";
const src = "data:image/jpeg;base64," + readFileSync("public/campuscharts.jpg").toString("base64");
for (const size of [64, 192, 512]) {
  const height = size * (size === 64 ? 1.31 : 1.1);
  const tile = h("div", {style: {display:"flex", alignItems:"center",
    justifyContent:"center", width:size, height:size, overflow:"hidden",
    background:"#111113"}}, h("img", {src, width:height*16/9, height, style:{flexShrink:0}}));
  const image = new ImageResponse(tile, { width:size, height:size });
  writeFileSync("public/chart-" + size + ".png", new Uint8Array(await image.arrayBuffer()));
}
