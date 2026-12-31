import type { Item } from "../discovery/catalogue";
export type School = {
  id: string;
  initials: string;
  name: string;
  state?: string;
};
export type Placement = Item & {
  position?: number;
  change?: string;
  edition?: string;
};
export type Highlights = {
  school: School;
  artists: Placement[];
  songs: Placement[];
  rising: Placement[];
  releases: Placement[];
  directory?: Placement[];
  spotlight?: { artist: Placement; wins: number };
  unavailable?: boolean;
};
export const periods = ["Weekly", "Monthly", "Yearly"];
export function returnPath(value: unknown) {
  return typeof value === "string" &&
    /^\/(explore|campuses)(\?.*)?$/.test(value)
    ? value
    : "/campuses";
}
