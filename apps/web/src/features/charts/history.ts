const seeds = [
  [
    [0, 1, 2, 3, 4, 5, 6, 7, 8],
    [1, 4, 0, 6, 2, 8, 3, 5, 7],
  ],
  [
    [3, 4, 1, 6, 2, 5, 0, 7, 8],
    [4, 2, 6, 1, 0, 5, 3, 8, 7],
  ],
  [
    [2, 1, 6, 5, 3, 0, 4, 8, 7],
    [6, 2, 1, 4, 3, 7, 5, 0, 8],
  ],
];
function trackAt(i: number, n: number) {
  if (n < 2) return 0;
  return (n + i) % 5 === 0 ? 1 : (n + i) % 5 === 2 ? 2 : 0;
}
function snapshot(kind: number, p: number, n: number, scope = "") {
  if (n < 0 || n >= editionCounts[p]) return [];
  const ids = seeds[p][kind].slice();
  // Deterministic shuffles provide repeatable history independent of profile analytics.
  let seed = (p + 1) * 113 + kind * 37 + n * 19;
  if (n)
    for (let k = ids.length - 1; k > 0; k--) {
      seed = (seed * 16807) % 2147483647;
      const swap = seed % (k + 1);
      [ids[k], ids[swap]] = [ids[swap], ids[k]];
    }
  return ids.filter(
    (i) =>
      !(n && i === 8) &&
      !(n === 1 && i === 7) &&
      !(n === 5 && i === 3) &&
      (!scope || scope === campus(i)),
  );
}

const editionCounts = [12, 12, 4];
const campus = (i: number) => ["FUTA", "UNILAG", "OAU"][i % 3];

export { campus, snapshot, trackAt, editionCounts };
export function history(
  tile: number,
  track: number | null,
  period: number,
  local = false,
) {
  return Array.from({ length: editionCounts[period] }, (_, n) => {
    if (track !== null && trackAt(tile, n) !== track) return 0;
    return (
      snapshot(
        Number(track !== null),
        period,
        n,
        local ? campus(tile) : "",
      ).indexOf(tile) + 1
    );
  });
}
