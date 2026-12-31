// Sample CampusCharts events only. Never read provider API counters, connection
// state or chart scores. Index 0 is 14 December, matching the profile graph.
const insightsEnd = Date.UTC(2026, 11, 14);
const insightDay = 86400000;
const insightLabels = {
  followers: "Net followers",
  views: "Song views",
  likes: "Song likes",
  saves: "Saves",
  clicks: "Link clicks",
};
const insightRanges = { 7: "7 days", 28: "28 days", 84: "12 weeks" };
const insightDate = (n, year = false) =>
  new Date(insightsEnd - n * insightDay).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    ...(year ? { year: "numeric" } : {}),
    timeZone: "UTC",
  });
const fmtCount = (n) => (n == null ? "—" : n.toLocaleString("en-GB"));
const sumValues = (values) => values.reduce((a, b) => a + b, 0);

// Generate reproducible daily campus and song buckets. Outbound links count
// clicks on CampusCharts, including service searches, never provider plays.
const insightsDays = Array.from({ length: 168 }, (_, n) =>
  schools.map((school, c) => {
    const followers = Math.max(
      0,
      [6, 3, 2][c] +
        Math.round(
          2 * Math.sin(n * 0.57 + c) + 1.7 * Math.cos(n * 0.19 + c * 3),
        ) -
        Math.floor(n / 42),
    );
    const songs = tracks[0].map((_, id) => {
      const date = releaseData(null, id).date;
      if (insightsEnd - n * insightDay < Date.parse(date)) return null;
      const views = Math.round(
        (1.35 + Math.sin((n + id * 8 + c) * 0.38) * 0.28 - n * 0.004) *
          [51, 36, 24][(c + id) % 3] +
          ((n * 7 + id * 19 + c) % 23),
      );
      const likes = Math.round(views * (0.16 + 0.05 * Math.sin(n + id + c)));
      const saves = Math.floor(views * (0.07 + 0.03 * Math.cos(n * 0.5 + id)));
      const links = services.map((_, p) =>
        Math.floor(
          views * [0.085, 0.045, 0.068, 0.032, 0.026][p] +
            ((n + p * 2 + id + c) % 4) / 4,
        ),
      );
      return { views, likes, saves, links, clicks: sumValues(links) };
    });
    return { followers, songs };
  }),
);

// Null means no coverage. For a release period, count only days on or after release.
function insightTotal(metric, start, length, id = null, campusIndex = null) {
  let total = null;
  for (let n = start; n < start + length; n++) {
    insightsDays[n].forEach((bucket, c) => {
      if (campusIndex !== null && campusIndex !== c) return;
      if (metric === "followers") {
        total = (total ?? 0) + bucket.followers;
        return;
      }
      bucket.songs.forEach((song, j) => {
        if (!song || (id !== null && id !== j)) return;
        const value =
          typeof metric === "number" ? song.links[metric] : song[metric];
        total = (total ?? 0) + value;
      });
    });
  }
  return total;
}
function insightSeries(metric, days, id, offset = 0) {
  const step = days === 84 ? 7 : 1;
  return Array.from({ length: days / step }, (_, i) =>
    insightTotal(metric, offset + days - (i + 1) * step, step, id),
  );
}
function overviewTrend(days, metric) {
  const values = insightSeries(metric, days, null);
  if (metric !== "followers") return values;
  let total = 1840 - sumValues(values);
  return values.map((value) => (total += value));
}
function insightDelta(now, before) {
  if (before == null || now == null) return "No comparison";
  const diff = now - before;
  return diff === 0 ? "No change" : (diff > 0 ? "+" : "") + fmtCount(diff);
}
function reportContext(raw) {
  const id = /^\d+$/.test(raw) && studio().songs[+raw] ? +raw : null;
  const saved = history.state?.report || {};
  const days = [7, 28, 84].includes(saved.days) ? saved.days : 28;
  const fields = Object.keys(insightLabels).filter(
    (field) => id === null || field !== "followers",
  );
  const metric = fields.includes(saved.metric) ? saved.metric : fields[0];
  return { days, id, fields, metric };
}
function setReport(patch) {
  history.replaceState(
    { ...history.state, report: { ...history.state?.report, ...patch } },
    "",
  );
  accountPage();
}
function reportSong(id) {
  const report = history.state?.report;
  navigate("#me/analytics" + (id === null ? "" : "/" + id));
  if (report) setReport(report);
}
// Campus counts at the end of the sample period sum to the public profile total.
const campusAudience = [892, 568, 380];
function audienceSplit() {
  return `<div class="audienceSplit"><strong>Follower mix</strong>${schools.map((s, c) => `<div class="flex between"><span>${s}</span><span>${campusAudience[c]} · ${((100 * campusAudience[c]) / listeners[0]).toFixed(1)}%</span></div>`).join("")}</div>`;
}
function artistAnalytics(raw) {
  if (role !== "artist")
    return (
      topbar("Artist analytics") +
      '<button class="dark" onclick="switchUser(\'artist\')">Preview as artist</button>'
    );
  const { days, id, metric, fields } = reportContext(raw),
    all = id === null,
    available = all || id < 3;
  const title = all ? names[0] : safe(studio().songs[id].title);
  document.title = "Artist analytics • CampusCharts";
  const total = (m, before = false) =>
    insightTotal(m, before ? days : 0, days, id);
  const current = total(metric),
    previous = total(metric, true);
  return `<div class="analysisPage">
 <div class="flex reportTop"><button aria-label="Back" onclick="back()">${icon(8)}</button>
 <strong>Artist analytics</strong><button class="outline" onclick="exportInsights()" ${available ? "" : "disabled"}>${uiIcon("M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5")}Export CSV</button></div>
 <div class="reportHero flex between"><div><small>CAMPUSCHARTS · SAMPLE DATA</small><h1>${title}</h1><p>${all ? "All songs" : names[0]} · ${insightDate(days - 1)} – ${insightDate(0, true)}</p></div>
 <div class="periods">${Object.entries(insightRanges)
   .map(
     ([n, label]) =>
       `<button aria-pressed="${+n === days}" onclick="setReport({days:${n}})">${label}</button>`,
   )
   .join("")}</div></div>
 ${!all ? `<div class="flex between"><button class="reset" onclick="reportSong(null)">← All songs</button><button class="reset" onclick="navigate('#me/release/${id}')">Song details ›</button></div>` : ""}
 ${
   !available
     ? '<div class="insightCard"><h2>Analytics unavailable</h2><p>This release has no sample activity. Its metrics are excluded from the totals.</p></div>'
     : `
 <div class="insightTiles">${fields
   .map((m) => {
     const a = total(m),
       b = total(m, true);
     return `<button aria-pressed="${metric === m}" onclick="setReport({metric:'${m}'})">${insightLabels[m]}<strong>${m === "followers" && a > 0 ? "+" : ""}${fmtCount(a)}</strong><small>${insightDelta(a, b)}</small></button>`;
   })
   .join("")}</div>
 <p class="compareNote">Changes vs ${insightDate(days * 2 - 1)} – ${insightDate(days, true)} · Previous ${insightRanges[days]}</p>
 <div class="insightGrid">
 <div class="insightCard"><div class="flex between"><h2>${insightLabels[metric]}</h2><small>${days === 84 ? "Weekly" : "Daily"}</small></div>
 <p>${metric === "followers" ? "1,840 followers at period end · " + fmtCount(1840 - current) + " at start" : metric === "clicks" ? "Outbound clicks from CampusCharts, including search links." : "Activity on CampusCharts only."}</p>
 ${insightPlot(metric, days, id)}
 <div class="legend"><span>Selected · ${fmtCount(current)}</span><span>Previous · ${fmtCount(previous)}</span></div>
 </div>
 <div class="insightCard"><h2>By campus</h2><p>${insightLabels[metric]} by fan campus</p>
 ${insightBars(
   schools,
   schools.map((_, c) => insightTotal(metric, 0, days, id, c)),
 )}
 ${metric === "followers" ? audienceSplit() : ""}
 </div></div>
 <div class="insightGrid">
 <div class="insightCard"><h2>${all ? "Song performance" : "Engagement breakdown"}</h2>
 ${all ? songPerformance(days) : insightBreakdown(fields, total)}
 </div>
 <div class="insightCard"><h2>Link clicks</h2><p>Destinations opened from CampusCharts. These clicks don’t confirm streams.</p>
 ${insightBars(
   services,
   services.map((_, p) => total(p)),
 )}</div></div>
 <details class="reportNotes"><summary>How to read this report</summary><p>Sample activity ends on 14 December 2026. Net followers are follows minus unfollows. Views are song page visits. Likes and saves count positive actions. A dash means no data, including dates before a song’s release. The comparison uses the preceding window of the same length.</p><p>External performance is shown separately on song detail pages. Report filters and link clicks do not change chart placement.</p></details>`
 }
 </div>`;
}

function insightBars(labels, values) {
  const largest = Math.max(...values, 1);
  return labels
    .map((label, i) => ({ label, value: values[i] }))
    .sort((a, b) => b.value - a.value)
    .map(
      ({ label, value }) =>
        `<div class="insightBar"><div class="flex between"><span>${label}</span><strong>${fmtCount(value)}</strong></div><div><i style="width:${(100 * value) / largest}%"></i></div></div>`,
    )
    .join("");
}
function songPerformance(days) {
  return `<p>Choose a song for its full report.</p><div class="songStats"><small>Song</small><small>Views</small><small>Likes</small><small>Saves</small></div>${studio()
    .songs.map((s, i) => ({ i, s, views: insightTotal("views", 0, days, i) }))
    .sort((a, b) => b.views - a.views)
    .map(
      ({ i, s, views }) =>
        `<button class="songStats" onclick="reportSong(${i})"><span>${safe(s.title)} ›</span><span>${fmtCount(views)}</span><span>${fmtCount(insightTotal("likes", 0, days, i))}</span><span>${fmtCount(insightTotal("saves", 0, days, i))}</span></button>`,
    )
    .join("")}`;
}
function insightBreakdown(fields, total) {
  return `<div class="songStats"><small>Metric</small><small>Now</small><small>Prior</small><small>Change</small></div>${fields.map((m) => `<div class="songStats"><span>${insightLabels[m]}</span><span>${fmtCount(total(m))}</span><span>${fmtCount(total(m, true))}</span><span>${total(m, true) == null ? "—" : insightDelta(total(m), total(m, true))}</span></div>`).join("")}`;
}

// Compare equivalent positions in each window, leaving gaps for unavailable data.
function insightPlot(metric, days, id) {
  const series = [0, days].map((offset) =>
    insightSeries(metric, days, id, offset),
  );
  const max = Math.max(1, ...series.flat()),
    len = series[0].length;
  const step = days / len;
  const x = (i) => 44 + (420 * i) / (len - 1),
    y = (v) => 16 + 135 * (1 - v / max);
  const points = series.map((values, k) => {
    let path = "",
      dots = "",
      gap = true;
    values.forEach((v, i) => {
      if (v == null) {
        gap = true;
        return;
      }
      path += (gap ? "M" : "L") + x(i) + " " + y(v);
      gap = false;
      dots += `<circle cx="${x(i)}" cy="${y(v)}" r="3.5"><title>${insightDate(days * k + days - 1 - step * i)} · ${v}</title></circle>`;
    });
    return `<g stroke="${k ? "#20786f" : "#db4a13"}" fill="white"><path d="${path}" stroke-width="3" fill="none" stroke-dasharray="${k ? "6 5" : "none"}"/>${dots}</g>`;
  });
  return `<svg class="insightPlot" viewBox="0 0 480 185" role="img" aria-label="${insightLabels[metric]} trend, values in table below">
 ${[0, Math.round(max / 2), max].map((v) => `<path d="M44 ${y(v)}H464" stroke="#e4e1db"/><text x="0" y="${y(v) + 4}">${v}</text>`).join("")}
 ${points.reverse().join("")}
 <text x="44" y="179">${insightDate(days - 1)}</text><text x="464" text-anchor="end" y="179">${insightDate(step - 1)}</text></svg>
 <details><summary>Compare ${step === 7 ? "weeks" : "days"}</summary><div class="reportTable"><table><thead><tr><th>Start</th><th>Value</th><th>Previous start</th><th>Value</th></tr></thead><tbody>
 ${series[0].map((v, i) => `<tr><td>${insightDate(days - 1 - step * i)}</td><td>${fmtCount(v)}</td><td>${insightDate(days * 2 - 1 - step * i)}</td><td>${fmtCount(series[1][i])}</td></tr>`).join("")}</tbody></table></div></details>`;
}

// Neutralise spreadsheet formulas in user-entered names before serialising CSV.
function csvField(value) {
  let text = String(value ?? "Unavailable");
  if (typeof value === "string" && /^\s*[=+@-]/.test(text)) text = "'" + text;
  return '"' + text.replaceAll('"', '""') + '"';
}
function exportInsights() {
  if (role !== "artist" || signedOut || !identity) return;
  const { id, days, fields } = reportContext(location.hash.split("/")[2]);
  if (id !== null && id >= 3) return;
  const rows = [
    [
      "CampusCharts sample data",
      user.artist.name,
      id === null ? "All songs" : studio().songs[id].title,
    ],
    ["Selected", insightDate(days - 1, true), insightDate(0, true)],
    ["Previous", insightDate(days * 2 - 1, true), insightDate(days, true)],
    ["Group", "Name", "Metric", "Selected", "Previous"],
  ];
  function row(group, name, m, track = id, c = null) {
    rows.push([
      group,
      name,
      insightLabels[m] || "Outbound clicks",
      ...[0, days].map((start) => insightTotal(m, start, days, track, c)),
    ]);
  }
  for (const m of fields) {
    row("Overview", "Total", m);
    schools.forEach((code, c) => row("Campus", code, m, id, c));
    if (id === null && m !== "followers")
      studio().songs.forEach((song, i) => row("Song", song.title, m, i));
  }
  if (id === null)
    schools.forEach((name, c) =>
      rows.push([
        "Audience",
        name,
        "Followers at end",
        campusAudience[c],
        campusAudience[c] - insightTotal("followers", 0, days, null, c),
      ]),
    );
  services.forEach((name, p) => row("Destination", name, p));
  const step = days === 84 ? 7 : 1;
  for (let start = days - step; start >= 0; start -= step) {
    for (const m of fields)
      rows.push([
        step === 7 ? "Week starting" : "Day",
        insightDate(start + step - 1, true),
        insightLabels[m],
        insightTotal(m, start, step, id),
        insightTotal(m, start + days, step, id),
      ]);
  }
  const url = URL.createObjectURL(
    new Blob(
      ["\uFEFF" + rows.map((r) => r.map(csvField).join(",")).join("\r\n")],
      { type: "text/csv;charset=utf-8" },
    ),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download =
    "CampusCharts-" +
    (id === null ? "artist" : "song-" + id) +
    "-" +
    days +
    "d.csv";
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 3000);
}
