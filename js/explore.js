// Explore keeps its filters in this browser history entry, separate from chart filters.
// Search text is always plain text. Existing artist display strings are HTML escaped.
const exploreMember = () => !!identity && !signedOut;
const plainArtist = (i) => (i === 0 ? user.artist.name : names[i]);
const plainGenre = (i) => (i === 0 ? user.artist.genre : genre[i]);
const fold = (text) =>
  text
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
let discovery,
  guestSearches = [];
function recentQueries() {
  return exploreMember() ? (user.noHistory?[]:user.searches || []) : guestSearches;
}
function saveQueries(entries) {
  if (exploreMember()) {
    if(user.noHistory)return;
    user.searches = entries;
    saveUser();
  } else guestSearches = entries;
}
function rememberSearch() {
  const text = discovery.text.trim();
  if (text)
    saveQueries(
      [text, ...recentQueries().filter((q) => fold(q) !== fold(text))].slice(
        0,
        5,
      ),
    );
}

// Only published snapshots are searchable. Avoid listing a chart fixture twice
// when it also has approved metadata in the artist studio.
function searchableSongs() {
  const catalogue = [];
  tracks.forEach((titles, i) =>
    titles.forEach((title, id) => {
      const data = i === 0 ? studio().songs[id].published : null;
      catalogue.push({
        i,
        id,
        title,
        style: data?.genre || plainGenre(i),
        credits: data?.features || "",
      });
    }),
  );
  studio().songs.forEach((song, id) => {
    if (id < 3 || !song.published || song.hidden || song.state === "Archived")
      return;
    const { title, genre: style, features } = song.published;
    catalogue.push({
      i: 0,
      id,
      title,
      style,
      credits: features || "",
      approved: true,
    });
  });
  return catalogue;
}
function explorePage() {
  document.title = "Explore • CampusCharts";
  discovery = {
    text: "",
    style: "",
    scope: "",
    kind: "All",
    ...history.state?.explore,
  };
  $("main").innerHTML = `<div class="explore">
 <div class="discoverHead"><h1>Explore</h1>
 <form role="search" onsubmit="event.preventDefault();rememberSearch();refreshDiscovery()">
 ${icon(1)}<input type="search" aria-label="Search artists, songs and campuses" maxlength="90" placeholder="Search music & artists" autocomplete="off" value="${safe(discovery.text)}" oninput="changeDiscovery({text:this.value})">
 <button aria-label="Search" type="submit">${uiIcon("M4 12h16m-7-7 7 7-7 7")}</button></form></div>
 <div class="exploreFilters"></div><div id="discoverBody"></div></div>`;
  refreshDiscovery();
}
function changeDiscovery(patch) {
  Object.assign(discovery, { kind: "All" }, patch);
  const input = $(".explore input");
  if (input.value !== discovery.text) input.value = discovery.text;
  history.replaceState({ ...history.state, explore: discovery }, "");
  refreshDiscovery();
}
function resetDiscovery() {
  changeDiscovery({ text: "", scope: "", style: "" });
}
function discoveryChips(items, action) {
  return items
    .map(
      (text, i) =>
        `<button onclick="${action}" data-index="${i}">${safe(text)}</button>`,
    )
    .join("");
}
function refreshDiscovery() {
  const { text, scope, style, kind } = discovery;
  const search = fold(text);
  const songs = searchableSongs();
  const styles = [
    ...new Set([
      ...names.map((_, i) => plainGenre(i)),
      ...songs.map((s) => s.style),
    ]),
  ];
  const filtered = !!(search || style || scope);
  $(".exploreFilters").innerHTML =
    `<div class="genrePills" aria-label="Genres">${styles.map((g) => `<button value="${safe(g)}" aria-pressed="${style === g}" onclick="changeDiscovery({style:discovery.style===this.value?'':this.value})">${safe(g)}</button>`).join("")}</div>
 <select aria-label="Filter by campus" onchange="changeDiscovery({scope:this.value})"><option value="">All campuses</option>${schools.map((s) => `<option ${s === scope ? "selected" : ""}>${s}</option>`).join("")}</select>`;
  const body = $("#discoverBody");
  if (!filtered) {
    body.innerHTML = discoveryHome();
    return;
  }
  const matches = (...fields) =>
    fields.some((field) => fold(field).includes(search));
  const fits = (i, g) =>
    (!scope || school(i) === scope) && (!style || style === g);
  const artistMatches = names
    .map((_, i) => i)
    .filter(
      (i) =>
        fits(i, plainGenre(i)) &&
        matches(
          plainArtist(i),
          plainGenre(i),
          school(i),
          longNames[schools.indexOf(school(i))],
        ),
    );
  const trackMatches = songs.filter(
    (s) =>
      fits(s.i, s.style) &&
      matches(
        s.title,
        s.credits,
        plainArtist(s.i),
        s.style,
        school(s.i),
        longNames[schools.indexOf(school(s.i))],
      ),
  );
  const campusMatches = schools.filter(
    (s, i) => !style && (!scope || scope === s) && matches(s, longNames[i]),
  );
  const sections = {
    Artists: artistMatches.map((i) =>
      discoveryRow(i, names[i], genre[i] + " · " + school(i)),
    ),
    Songs: trackMatches.map((s) =>
      discoveryRow(
        s.i,
        safe(s.title),
        names[s.i] +
          (s.credits ? " feat. " + safe(s.credits) : "") +
          " · " +
          safe(s.style),
        s.id,
        s.approved,
      ),
    ),
    Campuses: campusMatches.map(
      (s) =>
        `<button class="row" onclick="rememberSearch();visitCampus('${s}')">${icon(5)}<span class="name">${s}<small>${longNames[schools.indexOf(s)]}</small></span>›</button>`,
    ),
  };
  const content = Object.entries(sections)
    .filter(([key, rows]) => rows.length && (kind === "All" || key === kind))
    .map(
      ([key, rows]) =>
        `<section><h2>${key} <small>${rows.length}</small></h2>${rows.join("")}</section>`,
    )
    .join("");
  body.innerHTML = `<div class="resultNav flex">${["All", ...Object.keys(sections)].map((k) => `<button aria-pressed="${kind === k}" onclick="changeDiscovery({kind:'${k}'})">${k}</button>`).join("")}<button class="reset" onclick="resetDiscovery()">Clear filters</button></div>
 ${content || '<div class="empty" role="status"><h2>No matches</h2><p>Try another name or clear the campus and genre filters.</p><button class="outline" onclick="resetDiscovery()">Back to Explore</button></div>'}`;
}
function discoveryRow(
  i,
  title,
  description,
  id = null,
  approved = false,
  recordSearch = true,
) {
  const destination = approved
    ? "campusRelease(" + id + ")"
    : "navigate('#" +
      (id === null ? "artist/" + i : "song/" + i + "/" + id) +
      "')";
  return `<button class="row" onclick="${recordSearch ? "rememberSearch();" : ""}${destination}"><span class="photo ${id === null ? "roundArt" : "c" + (id % 3)}" ${pic(i)}></span><span class="name">${title}<small>${description}</small></span>›</button>`;
}

// These suggestions are editorial samples, never derived from visitor telemetry.
function pickSearch(text) {
  changeDiscovery({ text });
  rememberSearch();
}
function discoveryHome() {
  const recent = recentQueries();
  const active = exploreMember(),
    home = active ? user[role].campus : "";
  const editorial = ["Soft Life", "Alté", "After Hours", "UNILAG"];
  const newMusic = recentReleases("").slice(0, 5);
  return `${recent.length ? `<div class="searchChips"><strong>Recent</strong>${discoveryChips(recent, "pickSearch(recentQueries()[this.dataset.index])")}<button class="reset" onclick="saveQueries([]);refreshDiscovery()">Clear recent</button></div>` : ""}
 <div class="searchChips"><strong>${uiIcon(noticePaths.rank)} Trending searches</strong>${discoveryChips(editorial, "pickSearch(this.textContent)")}<small>Sample data</small></div>
 ${recommendations(home)}
 <div class="discoverGrid">${risingArtists("")}
 <section><h2>New releases</h2><p>Latest from all campuses</p>
 ${newMusic.map((r) => discoveryRow(r.i, r.title, names[r.i] + " · " + school(r.i), r.id, r.approved)).join("")}</section></div>
 <section><div class="flex between"><h2>${home ? "From " + home : "Explore campuses"}</h2>${home ? `<button class="reset" onclick="visitCampus('${home}')">Campus page ›</button>` : ""}</div>
 ${
   home
     ? snapshot(0, 0, 0, home)
         .map((i) => discoveryRow(i, names[i], genre[i]))
         .join("")
     : schools
         .map(
           (s, i) =>
             `<button class="row" onclick="visitCampus('${s}')">${icon(5)}<span class="name">${s}<small>${longNames[i]}</small></span>›</button>`,
         )
         .join("")
 }</section>`;
}

// Recommendation affinity affects display order on Explore only. Exclude followed
// and disliked artists, and explain the strongest reason for each suggestion.
function recommendations(home) {
  const liked = (i) =>
    reactions["artist-" + i] === 1 ||
    tracks[i].some((_, j) => reactions["song-" + i + "-" + j] === 1);
  const interests = new Set(
    home ? genre.filter((_, i) => following.includes(i) || liked(i)) : [],
  );
  const cards = names
    .map((_, i) => {
      const affinity = interests.has(genre[i]),
        local = home === school(i);
      return {
        i,
        weight: (affinity ? 2 : 0) + (local ? 1 : 0),
        why: affinity
          ? "More " + genre[i]
          : local
            ? "From your campus"
            : genre[i] + " · " + school(i),
      };
    })
    .filter(
      ({ i }) =>
        !home ||
        (!following.includes(i) &&
          reactions["artist-" + i] !== -1 &&
          !(role === "artist" && i === 0)),
    )
    .sort((a, b) => b.weight - a.weight)
    .slice(0, 4);
  if (!cards.length) return "";
  return `<section><h2>${home ? "For you" : "Artists to discover"}</h2><div class="artistPicks">${cards.map(({ i, why }) => `<button class="photo" ${pic(i)} onclick="navigate('#artist/${i}')"><span><strong>${names[i]}</strong>${why}</span></button>`).join("")}</div></section>`;
}
