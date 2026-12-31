import { awards, collection } from "../details/fixtures";
import { campus, history } from "../charts/history";
import { label } from "../campuses/sample";
import type { Collection, Medal } from "./model";

export function sampleMedals(tile: number, track: number | null): Collection {
  const items: Medal[] = [];
  if (track === null) {
    for (const design of collection(tile)) {
      const [title, tier, description] = awards[design];
      items.push({ id: String(design), title, tier, description, design });
    }
  } else {
    // The prototype has artist fixtures only. Use actual local song placements for sample podiums.
    history(tile, track, 0, true).forEach((position, offset) => {
      if (position < 1 || position > 3) return;
      const [title, tier] = awards[position];
      const earned = label(0, offset);
      items.push({
        id: "week-" + offset,
        title,
        tier,
        design: position,
        earned,
        description:
          "Finished #" +
          position +
          " on the campus song chart for " +
          earned +
          ".",
        edition: "/?tab=songs&campus=" + campus(tile) + "&edition=" + offset,
      });
    });
  }
  return { items, total: items.length };
}
