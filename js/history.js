// Index zero is the latest sample edition. UTC keeps labels stable across time zones.
let edition = 0;
const editionCounts = [12, 12, 4];
function editionLabel(periodIndex, offset, short = false) {
  const date = new Date(Date.UTC(2026, 11, 14));
  const fmt = (options) =>
    date.toLocaleDateString("en-GB", { ...options, timeZone: "UTC" });
  if (periodIndex === 2) return String(2026 - offset);
  if (periodIndex === 1) {
    date.setUTCMonth(11 - offset);
    return fmt(short ? { month: "short" } : { month: "long", year: "numeric" });
  }
  date.setUTCDate(14 - offset * 7);
  if (short) return fmt({ day: "numeric", month: "short" });
  const start = date.getUTCDate(),
    month = date.getUTCMonth(),
    label = fmt({ day: "numeric", month: "short" });
  date.setUTCDate(start + 6);
  return (
    (month === date.getUTCMonth() ? start : label) +
    " – " +
    fmt({ day: "numeric", month: "long", year: "numeric" })
  );
}

// Sample snapshots use one track per artist per edition. A different track can
// occupy the same artist slot, so a song's history must match both IDs.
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
function trackAt(i, n) {
  if (n < 2) return 0;
  return (n + i) % 5 === 0 ? 1 : (n + i) % 5 === 2 ? 2 : 0;
}
function snapshot(kind, p, n, scope = "") {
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
      (!scope || scope === school(i)),
  );
}
function place(i, j, p, n, scope = "") {
  if (j !== null && trackAt(i, n) !== j) return null;
  return snapshot(Number(j !== null), p, n, scope).indexOf(i) + 1 || null;
}
function historyStats(i, j, p, n, scope = "") {
  const ranks = Array.from({ length: editionCounts[p] - n }, (_, k) =>
    place(i, j, p, n + k, scope),
  );
  const present = ranks.filter(Boolean);
  const [current, previous] = ranks;
  let change = "—";
  if (current && ranks.length > 1) {
    if (!previous) change = present.length > 1 ? "Re-entry" : "New";
    else if (previous !== current)
      change =
        (previous > current ? "▲ " : "▼ ") + Math.abs(previous - current);
  }
  return {
    current,
    previous,
    change,
    peak: present.length ? Math.min(...present) : null,
    count: present.length,
    wins: present.filter((r) => r === 1).length,
  };
}
const rankText = (r) => (r ? "#" + r : "—");
function movement(i) {
  const { change } = historyStats(
    i,
    chartType ? trackAt(i, edition) : null,
    period,
    edition,
    campus,
  );
  return `<span class="move ${change.startsWith("▲") ? "up" : change.startsWith("▼") ? "down" : change === "—" ? "" : "entry"}">${change}</span>`;
}
function editionBar() {
  const chevron = uiIcon("M9 6l6 6-6 6");
  const last = editionCounts[period] - 1;
  return `<div class="editions">
 <button aria-label="Previous edition" ${edition === last ? "disabled" : ""} onclick="chooseEdition(${edition + 1})">${chevron}</button>
 <button class="editionDate" aria-haspopup="dialog" onclick="editionPicker()">${icon(6)}<span>${editionLabel(period, edition)}</span>${chevron}</button>
 <button aria-label="Next edition" ${!edition ? "disabled" : ""} onclick="chooseEdition(${edition - 1})">${chevron}</button>
 ${edition ? '<button class="reset" onclick="chooseEdition(0)">Latest</button>' : ""}</div>`;
}
function editionPicker() {
  show(`<h2>Chart history</h2><p>${periods[period]} · ${campus || "Nationwide"} · Sample editions</p>
 ${Array.from({ length: editionCounts[period] }, (_, n) => `<button class="option" aria-pressed="${n === edition}" onclick="chooseEdition(${n})"><span>${editionLabel(period, n)}</span>${n === 0 ? "Latest" : ""}</button>`).join("")}`);
}
function chooseEdition(n) {
  edition = n;
  modal.close();
  render();
  history.replaceState(
    { ...history.state, page, chartType, campus, period, edition, query },
    "",
  );
}
function trackSummary(i, j) {
  const s = historyStats(i, j, 0, 0);
  return s.count
    ? `Peak #${s.peak} · ${s.count} week${s.count === 1 ? "" : "s"} on chart`
    : "Outside the weekly archive";
}

// Plot the national and campus lines on one inverted scale. Missing points break
// the line, rather than placing an unranked song at zero or interpolating a rank.
function rankGraph(i, j, p, n, local) {
  const size = editionCounts[p],
    width = 288;
  const x = (k) => 322 - (width * k) / (size - 1),
    y = (r) => 14 + (r - 1) * 15;
  const line = (scope, color) => {
    let path = "",
      dots = "",
      move = true;
    for (let k = size - 1; k >= 0; k--) {
      const r = place(i, j, p, k, scope);
      if (!r) {
        move = true;
        continue;
      }
      path += (move ? "M" : "L") + x(k) + " " + y(r);
      move = false;
      dots += `<circle cx="${x(k)}" cy="${y(r)}" r="${k === n ? 5 : 3}" stroke="${color}" stroke-width="2" fill="white"><title>${editionLabel(p, k)} · ${scope || "Nationwide"} #${r}</title></circle>`;
    }
    return `<path d="${path}" stroke="${color}" stroke-width="2.5" ${scope ? 'stroke-dasharray="5 4"' : ""} fill="none"/>${dots}`;
  };
  return `<svg viewBox="0 0 340 166" role="img" aria-label="Rank history, highest rank at top. Exact positions in edition list below.">
 ${[1, 3, 5, 7, 9].map((r) => `<text x="1" y="${y(r) + 4}">#${r}</text><path stroke="#e4e1dc" d="M30 ${y(r)}H330"/>`).join("")}
 <path stroke="#b8b2a9" stroke-dasharray="3 3" d="M${x(n)} 4V141"/>
 ${line("", "#d44210")}${line(school(i), "#11746a")}
 ${[size - 1, Math.floor(size / 2), 0].map((k, a) => `<text x="${[25, 170, 335][a]}" y="160" text-anchor="${["start", "middle", "end"][a]}">${editionLabel(p, k, true)}</text>`).join("")}
 ${Array.from({ length: size }, (_, k) => `<rect x="${x(k) - 12}" y="0" width="24" height="165" fill="transparent" style="cursor:pointer" onclick="setPanel(${i},${j},${p},${k},${local})"><title>${editionLabel(p, k)} · Nationwide ${rankText(place(i, j, p, k))} · ${school(i)} ${rankText(place(i, j, p, k, school(i)))}</title></rect>`).join("")}</svg>`;
}
function rankingPanel(
  i,
  j,
  p = period,
  n = edition,
  local = campus === school(i),
) {
  const scope = local ? school(i) : "",
    stats = historyStats(i, j, p, n, scope);
  const update = (periodIndex, offset, home) =>
    `setPanel(${i},${j},${periodIndex},${offset},${home})`;
  const units = ["Weeks", "Months", "Years"][p];
  return `<div class="flex between"><h2>Chart history</h2><small>Sample data</small></div>
 <div class="periods">${periods.map((label, k) => `<button aria-pressed="${p === k}" onclick="${update(k, k === p ? n : 0, local)}">${label}</button>`).join("")}</div>
 <div class="scopeTabs">${["Nationwide", school(i)].map((label, k) => `<button aria-pressed="${local === !!k}" onclick="${update(p, n, !!k)}">${label} ${rankText(place(i, j, p, n, k ? school(i) : ""))}</button>`).join("")}</div>
 ${rankGraph(i, j, p, n, local)}
 <div class="flex between"><strong>${editionLabel(p, n)}</strong><b>${stats.current ? stats.change : "Off chart"}</b></div>
 <div class="rankFacts">${[
   ["Position", rankText(stats.current)],
   ["Previous", rankText(stats.previous)],
   ["Peak", rankText(stats.peak)],
   [units + " on chart", stats.count],
   [units + " at #1", stats.wins],
 ]
   .map(
     ([label, value]) =>
       `<span><small>${label}</small><strong>${value}</strong></span>`,
   )
   .join("")}</div>
 <small>Totals through this edition within the sample archive. Gaps mean unranked.</small>
 <details><summary>Compare all editions</summary>
 <div class="rankRow"><small>Edition</small><small>National</small><small>${school(i)}</small></div>
 ${Array.from({ length: editionCounts[p] }, (_, k) => `<button class="rankRow" aria-pressed="${k === n}" onclick="${update(p, k, local)}">${editionLabel(p, k)}<span>${rankText(place(i, j, p, k))}</span><span>${rankText(place(i, j, p, k, school(i)))}</span></button>`).join("")}</details>
 <button class="outline" onclick="openEdition(${Number(j !== null)},${p},${n},'${scope}')">View this chart ↗</button>`;
}
function setPanel(i, j, p, n, local) {
  const panel = $("#rankPanel"),
    open = panel.querySelector("details").open;
  panel.innerHTML = rankingPanel(i, j, p, n, local);
  panel.querySelector("details").open = open;
  if (open) panel.scrollIntoView({ block: "start" });
}
function openEdition(kind, p, n, scope) {
  history.replaceState(
    {
      ...history.state,
      page,
      chartType,
      query,
      campus,
      period,
      edition,
      y: scrollY,
    },
    "",
  );
  history.pushState(
    {
      page: 0,
      chartType: kind,
      query: "",
      campus: scope,
      period: p,
      edition: n,
    },
    "",
    location.href.split("#")[0],
  );
  route();
}
