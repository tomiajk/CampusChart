// Shared DOM handles. Scripts run after the shell so the dialog already exists.
const $ = (s) => document.querySelector(s),
  modal = $("dialog");

// Artist IDs are array positions. Keep songs, profiles, rankings and portrait tiles aligned.
const names = [
    "Kayo",
    "Amara V",
    "Dremo J",
    "Tobi Grey",
    "Mira Sol",
    "Zeno",
    "Naya",
    "Seyi B",
    "Lola Rae",
  ],
  songs = [
    "After Hours",
    "Soft Life",
    "Outside",
    "Palmwine",
    "Closer",
    "No Sleep",
    "Replay",
    "Slow Down",
    "Sunrise",
  ],
  schools = ["FUTA", "UNILAG", "OAU"];
const paths = [
  "M4 20V12M11 20V4M18 20V8",
  "M21 21l-5-5M18 10a8 8 0 1 1-16 0 8 8 0 1 1 16 0",
  "M12 21L3 12C-2 4 8 1 12 7C16 1 26 4 21 12Z",
  "M3 17l9-10 9 10M3 11l9-10 9 10",
];
const icon = (i) =>
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' +
  paths[i] +
  '"/></svg>';

// Pages: 0 Charts, 1 Explore, 2 Following. Chart type: 0 artists, 1 songs.
let page = 0,
  chartType = 0,
  campus = "",
  query = "",
  following = [];

// Historical rankings use the same snapshots as the performance graphs.
const order = () => snapshot(chartType, period, edition);
const school = (i) => (i === 0 ? user.artist.campus : schools[i % 3]),
  title = (i) => (chartType ? tracks[i][trackAt(i, edition)] : names[i]),
  sub = (i) => (chartType ? names[i] + " · " + school(i) : school(i));

// Filter after ordering. Display ranks are local to the campus, but scores use the full order.
const list = () => order().filter((i) => !campus || campus === school(i));
// Illustrative points follow fixture order. Provider metrics never enter chart scoring.
const score = (i) => (87.4 - order().indexOf(i) * 3.7).toFixed(1);

// The portrait sheet is a 3 × 3 grid. CSS uses separate crop offsets for thumbnails and heroes.
function pic(i) {
  if(i===0&&user.artist.photo)return imageStyle(user.artist.photo);
  let x = [0.3, 50, 99.7][i % 3],
    y = Math.floor(i / 3);
  return `style="--pos:${x}% ${[0.3, 50, 99.7][y]}%;--x:${x}%;--y:${0.4 + y * 45.8}%"`;
}
let period = 0,
  draft = 0,
  uni = "";
const periods = ["Weekly", "Monthly", "Yearly"],
  longNames = [
    "Federal University of Technology, Akure",
    "University of Lagos",
    "Obafemi Awolowo University",
  ];

// Icon indices appear in templates across files. Append new paths to preserve existing indices.
paths.push(
  "M3 6H21M3 17H21M9 3V9M15 14V20",
  "M2 8L12 3L22 8H2ZM5 11V18M12 11V18M19 11V18M2 21H22",
  "M3 5H21V21H3ZM7 3V7M17 3V7M3 10H21",
  "M22 12A10 10 0 1 1 2 12A10 10 0 1 1 22 12M2 12H22M12 2C6 7 6 17 12 22C18 17 18 7 12 2",
);

// Work on temporary campus (uni) and period (draft) values. Only Apply commits them.
function filters() {
  uni = campus;
  draft = period;
  panel();
}
// Center control icons in the same square instead of relying on font baselines.
function uiIcon(path) {
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${path}"/></svg>`;
}

function panel() {
  modal.innerHTML = `<div class="filterPanel">
    <div class="filterHead flex between">
      <h2 id="filterTitle">Chart filters</h2>
      <button class="close" aria-label="Close" onclick="modal.close()">${uiIcon("M6 6l12 12M6 18L18 6")}</button>
    </div>
    <div class="filterBody">
      <h3 class="flex">${icon(5)} Campus</h3>
      <label class="lookup">${icon(1)}<input type="search" placeholder="Search by name or initials" aria-label="Search campuses" oninput="choices(this.value)"></label>
      <div id="choices" role="group" aria-label="Campuses"></div>
      <div class="flex between periodHeading"><h3 class="flex">${icon(6)} Period</h3><span class="date" aria-live="polite"></span></div>
      <div class="periods" role="group" aria-label="Chart period">${periods.map((s, i) => `<button onclick="selectPeriod(${i})">${s}</button>`).join("")}</div>
    </div>
    <div class="filterFoot flex">
      <button class="reset" onclick="resetFilters()">Reset all</button>
      <button class="dark" onclick="applyFilters()">Apply filters</button>
    </div>
  </div>`;
  modal.setAttribute("aria-labelledby", "filterTitle");
  modal.addEventListener(
    "close",
    () => modal.removeAttribute("aria-labelledby"),
    { once: true },
  );
  choices("");
  selectPeriod(draft);
  modal.showModal();
}

// Keep focus and the current search in place while the artist changes options.
function selectPeriod(index) {
  draft = index;
  modal
    .querySelectorAll(".periods button")
    .forEach((button, i) => button.setAttribute("aria-pressed", i === draft));
  $(".filterPanel .date").textContent = editionLabel(
    draft,
    draft === period ? edition : 0,
  );
}
function selectCampus(button) {
  uni = button.value;
  modal
    .querySelectorAll("#choices button")
    .forEach((option) =>
      option.setAttribute("aria-pressed", option === button),
    );
}
function resetFilters() {
  uni = "";
  $(".lookup input").value = "";
  choices("");
  selectPeriod(0);
}
function applyFilters() {
  const offset = period === draft ? edition : 0;
  campus = uni;
  period = draft;
  chooseEdition(offset);
}

// The empty campus code represents the nationwide chart. Refresh only the options while typing.
function choices(q) {
  $("#choices").innerHTML =
    ["", ...schools]
      .map((s, i) => {
        let name = longNames[i - 1] || "Nationwide";
        return ((s || "All campuses") + " " + name)
          .toLowerCase()
          .includes(q.trim().toLowerCase())
          ? `<button class="option" aria-pressed="${s === uni}" value="${s}" onclick="selectCampus(this)"><span>${s || "All campuses"}<small>${name}</small></span><b>${uiIcon("M5 12l5 5 9-10")}</b></button>`
          : "";
      })
      .join("") ||
    '<p role="status">No matching campuses. Try another name or initials.</p>';
}
function go(n) {
  if (n === 1) return navigate("#explore");
  history.pushState(
    { page: n, query: "", campus: "", period: 0, edition: 0, chartType: 0 },
    "",
    location.href.split("#")[0],
  );
  page = n;
  query = "";
  campus = "";
  period = 0;
  edition = 0;
  chartType = 0;
  route();
  scrollTo(0, 0);
}

// Compute ranks before the following filter so a match keeps its chart position.
function rows(ids) {
  return (
    ids
      .map((i) => {
        const rank = list().indexOf(i);
        return `<button class="row" onclick="detail(${i})"><span class="rank">${rank + 1}</span>${movement(i)}<span class="photo" ${pic(i)}></span><span class="name">${title(i)}<small>${sub(i)}</small></span>${score(i)}<span class="arrow">›</span></button>`;
      })
      .join("") ||
    '<p class="empty">' +
      (page === 2
        ? "Follow artists from their profiles to see them here."
        : "No matches. Try another artist or song.") +
      "</p>"
  );
}
function results() {
  $("#results").innerHTML = rows(list().filter((i) => following.includes(i)));
}

// Rebuild the shared navigation and page. Charts feature the leader separately from the rows.
function render() {
  $("nav").innerHTML = ["Charts", "Explore", "Following"]
    .map(
      (s, i) =>
        `<button class="${page === i ? "active" : ""}" onclick="go(${i})">${icon(i)}${s}</button>`,
    )
    .join("");
  $("nav").insertAdjacentHTML?.(
    "beforeend",
    '<button id="campusNav" onclick="visitCampus()">' +
      icon(5) +
      "Campuses</button>",
  );
  $(".avatar").innerHTML = avatar();
  renderBell();
  if (page === 1) return explorePage();
  let [i, ...rest] = list();
  $("main").innerHTML =
    `<h1>${page === 2 ? "Following" : periods[period] + " chart"}</h1>${page ? "<p>Weekly artist rankings</p>" : editionBar()}
${
  page === 2
    ? ""
    : `<div class="controls"><div class="toggle">${["Artists", "Songs"].map((s, j) => `<button class="${chartType === j ? "selected" : ""}" onclick="chartType=${j};chooseEdition(edition)">${s}</button>`).join("")}</div>
${page ? "" : `<button class="outline filter" onclick="filters()">${icon(4)} Filters</button>`}</div>`
}
${
  page
    ? '<div id="results"></div>'
    : `
<div class="grid"><div><button class="photo hero" ${pic(i)} onclick="detail(${i})"><span class="tag">#1 ${campus ? "IN " + campus : "NATIONWIDE"} ${movement(i)}</span><span class="caption flex between"><span><strong>${title(i)}</strong>${sub(i)} &nbsp; · &nbsp; ${score(i)} pts</span><b class="circle">↗</b></span></button>
</div>
<div><div class="flex labels"><span>RANK</span>${chartType ? "SONG" : "ARTIST"}<span class="score">SCORE</span><span class="arrow"></span></div>${rows(rest)}</div></div>
<details class="method"><summary>How rankings work · Sample scores</summary><p>Only activity on CampusCharts counts toward artist and song rankings. External plays, views and likes don’t earn points. Artists can chart without connecting a platform.</p><p>These sample rankings illustrate the design. Your reactions and follows won’t change them yet.</p></details>`
}`;
  if (page) {
    results();
  }
}

// All overlays reuse one native dialog. Callers supply HTML for its contents.
function show(s) {
  modal.innerHTML =
    '<div class="flex between"><b>CampusCharts</b><button class="close" aria-label="Close" onclick="modal.close()">×</button></div>' +
    s;
  if (!modal.open) modal.showModal();
}
