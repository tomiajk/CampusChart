import { songs } from "../charts/sample";
const genre = [
  "Afrofusion",
  "Afrobeats",
  "Alté",
  "Afrobeats",
  "R&B",
  "Hip-hop",
  "Afropop",
  "Soul",
  "Afropop",
];
const bios = [
  "Raised in Lagos, recording in Akure. Kayo pairs palm-wine guitar with late-night synths and sings about the long ride home.",
  "Amara V brings airy harmonies and bright percussion to stories of student life in Lagos.",
  "Dremo J builds songs around clipped drums, spoken verses and recordings from the streets of Ife.",
  "Tobi Grey turns campus jam sessions into guitar-led dance tracks.",
  "Mira Sol layers soft vocals over stripped-back keys and slow grooves.",
  "Zeno writes quick-fire verses over bass-heavy beats made in his hostel room.",
  "Naya mixes call-and-response choruses with live percussion from her campus band.",
  "Seyi B started at open mic nights, singing over a borrowed keyboard.",
  "Lola Rae writes upbeat pop songs about friendships that survive graduation.",
];
const listeners = [1840, 1723, 1643, 1355, 1031, 977, 863, 745, 503];
const awards = [
  [
    "Monthly champion",
    "Gold",
    "Finished #1 on the nationwide artist chart for November 2026.",
  ],
  [
    "Weekly champion",
    "Gold",
    "Held first place on the campus artist chart for the full week of 7–13 December 2026.",
  ],
  [
    "Weekly runner-up",
    "Silver",
    "Finished second on the nationwide artist chart for 23–29 November 2026.",
  ],
  [
    "Podium finish",
    "Bronze",
    "Placed third on the campus chart for 2–8 November 2026.",
  ],
  [
    "Breakthrough",
    "Rising star",
    "Climbed ten places in a single chart week in October 2026.",
  ],
  [
    "Chart regular",
    "Eight weeks",
    "Appeared on the weekly artist chart for eight weeks in a row.",
  ],
];
function collection(i: number) {
  return [
    [0, 1, 2, 3, 4, 5],
    [1, 2, 4, 5],
    [2, 3, 4, 5],
    [1, 3, 5, 4],
    [2, 4, 5],
    [3, 4, 5],
    [1, 5, 4],
    [3, 5],
    [4],
  ][i];
}

export { genre, bios, songs, listeners, awards, collection };
export { campus } from "../charts/history";
