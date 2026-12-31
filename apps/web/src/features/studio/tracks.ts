export const tracks = [
  {
    provider: "YouTube",
    title: "After Hours",
    stats: ["18,420", "Hidden", "126"],
  },
  {
    provider: "YouTube",
    title: "City Lights",
    stats: ["4,810", "319", "Unavailable"],
  },
  { provider: "YouTube", title: "Night Bus", stats: ["3,901", "241", "18"] },
  {
    provider: "SoundCloud",
    title: "After Hours",
    stats: ["9,230", "732", "81"],
  },
  { provider: "SoundCloud", title: "Night Bus", stats: ["1,305", "91", "12"] },
].map((t) => ({ ...t, url: "Sample · " + t.provider + " · " + t.title }));
