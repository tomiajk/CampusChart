import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "CampusCharts",
    short_name: "CampusCharts",
    description: "Nigerian campus music charts and recent offline editions.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    theme_color: "#c6fa51",
    background_color: "#faf9f6",
    icons: [192, 512].flatMap((size) =>
      (["any", "maskable"] as const).map((purpose) => ({
        src: "/chart-" + size + ".png",
        sizes: size + "x" + size,
        type: "image/png",
        purpose,
      })),
    ),
  };
}
