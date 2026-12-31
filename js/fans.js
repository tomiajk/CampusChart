// Personal collections are independent of reactions and following. Store them on
// the profile so replacing a demo profile starts a fresh collection and history.
function fanData() {
  return (user.fanData ??= {
    saved: [],
    favourites: [],
    events: [],
    awards: [],
  });
}
const fanMember = () => role === "fan" && exploreMember();
const fanGoals = [
  ["Collector", "Save three different songs.", 3, "save", 3],
  ["Talent scout", "Favourite two artists.", 4, "favourite", 2],
  ["Campus explorer", "Follow artists from three campuses.", 5, "campus", 3],
  ["Music fan", "Like five different songs.", 1, "songLike", 5],
];
function earnedMedals() {
  return [
    ["First step", "You joined CampusCharts.", 1],
    ...fanData().awards.map((a) => fanGoals[a.id]),
  ];
}
function goalCount(type) {
  const events = fanData().events;
  if (type === "campus")
    return new Set(
      events.filter((e) => e.type === "follow").map((e) => e.school),
    ).size;
  return new Set(
    events
      .filter((e) =>
        type === "songLike"
          ? e.type === "like" && e.key.includes("-")
          : e.type === type,
      )
      .map((e) => e.key),
  ).size;
}

// Log the first positive action per item per calendar year. Removing an item
// changes the current library but never erases an earned milestone or double-counts it.
function logFanAction(type, key) {
  if (!fanMember()) return;
  const data = fanData(),
    now = new Date();
  key = String(key);
  if (
    data.events.some(
      (e) =>
        e.type === type &&
        e.key === key &&
        new Date(e.time).getFullYear() === now.getFullYear(),
    )
  )
    return;
  const i = Number(key.split("-")[0]);
  data.events.unshift({
    type,
    key,
    time: now.getTime(),
    school: school(i),
    genre:
      (i === 0 && studio().songs[key.split("-")[1]]?.published?.genre) ||
      plainGenre(i),
  });
  fanGoals.forEach(([title, why, , metric, target], id) => {
    if (data.awards.some((a) => a.id === id) || goalCount(metric) < target)
      return;
    data.awards.push({ id, time: now.getTime() });
    deliver(
      "fan",
      "medals",
      "New medal unlocked",
      title + " · " + why,
      "#me/medals",
    );
  });
  saveUser();
  renderBell();
}
// Opening a provider search is observable. Playback on the destination is not.
window.addEventListener?.("click", (event) => {
  const key = event.target.closest("[data-track] a")?.closest("[data-track]")
    .dataset.track;
  if (key) logFanAction("open", key);
});
function collectButton(i, j) {
  if (role !== "fan" && !signedOut) return "";
  const saved = j !== undefined,
    key = saved ? i + "-" + j : String(i);
  const on =
    fanMember() && fanData()[saved ? "saved" : "favourites"].includes(key);
  return `<button class="collect outline" aria-pressed="${on}" onclick="toggleCollection('${key}',this)">${uiIcon(saved ? "M6 3h12v18l-6-4-6 4Z" : "M12 2l3 6 7 1-5 5 1 7-6-3-6 3 1-7-5-5 7-1Z")}${saved ? (on ? "Saved song" : "Save song") : on ? "Favourite artist" : "Add to favourites"}</button>`;
}
function toggleCollection(key, button) {
  if (!fanMember()) return navigate("#me/library");
  const song = key.includes("-"),
    field = song ? "saved" : "favourites",
    data = fanData();
  if (data[field].includes(key))
    data[field] = data[field].filter((k) => k !== key);
  else {
    data[field].unshift(key);
    logFanAction(song ? "save" : "favourite", key);
  }
  saveUser();
  if (button) {
    const [i, j] = key.split("-").map(Number);
    const wrap = button.parentElement;
    button.outerHTML = collectButton(i, j);
    wrap.querySelector(".collect").focus({ preventScroll: true });
    if (modal.open && location.hash.startsWith("#me/library"))
      modal.addEventListener(
        "close",
        () => {
          if (location.hash.startsWith("#me/library")) route();
        },
        { once: true },
      );
  } else route();
}
function collections() {
  const { saved, favourites } = fanData();
  return {
    saved: ["Saved songs", saved],
    favourites: ["Favourite artists", favourites],
    likes: [
      "Liked songs",
      Object.keys(reactions)
        .filter((k) => k.startsWith("song-") && reactions[k] === 1)
        .map((k) => k.slice(5)),
    ],
    artists: [
      "Liked artists",
      Object.keys(reactions)
        .filter((k) => k.startsWith("artist-") && reactions[k] === 1)
        .map((k) => k.slice(7)),
    ],
    following: ["Following", following.map(String)],
  };
}
function fanDashboard() {
  const groups = collections();
  return `<section class="fanHome">
 <button class="fanBanner" onclick="navigate('#me/recap')"><span><small>YOUR YEAR IN MUSIC</small><strong>${new Date().getFullYear()} recap</strong>View and share →</span></button>
 <div class="flex between"><h2>My library</h2><button class="reset" onclick="navigate('#me/activity')">My activity ›</button></div>
 <div class="collectionGrid">${Object.entries(groups)
   .slice(0, 4)
   .map(
     ([id, [label, keys]], index) =>
       `<button onclick="navigate('#me/library/${id}')">${noticeGlyph(["releases", "leaders", "heart", "person"][index])}<span>${label}<small>${keys.length} ${keys.length === 1 ? "item" : "items"}</small></span></button>`,
   )
   .join("")}</div></section>`;
}
// Independent releases use studio IDs beyond the original three chart fixtures.
function fanLabel(i, j) {
  if (j === undefined) return names[i];
  if (j < 3) return tracks[i][j];
  const song = studio().songs[j];
  return song?.published && !song.hidden
    ? safe(song.published.title)
    : "Release unavailable";
}
function fanLibrary(tab) {
  const groups = collections();
  if (!Object.hasOwn(groups, tab)) tab = "saved";
  const [label, keys] = groups[tab];
  const canRemove = ["saved", "favourites"].includes(tab);
  const rows = keys
    .map((key) => {
      const [i, j] = key.split("-").map(Number);
      return `<div class="flex fanItem">${discoveryRow(i, fanLabel(i, j), j === undefined ? school(i) : names[i], j ?? null, j >= 3, false)}
 ${canRemove ? `<button class="removeFan" aria-label="Remove ${fanLabel(i, j)}" onclick="toggleCollection('${key}')">${uiIcon("M6 6l12 12M6 18L18 6")}</button>` : ""}</div>`;
    })
    .join("");
  return (
    topbar("My library") +
    `<div class="fanTabs">${Object.entries(groups)
      .map(
        ([id, [name]]) =>
          `<button aria-pressed="${id === tab}" onclick="navigate('#me/library/${id}')">${name}</button>`,
      )
      .join("")}</div>
 <h2>${label} <small>${keys.length}</small></h2>${rows || '<div class="caughtUp"><p>Nothing here yet. Explore artists and songs to build your library.</p><button class="dark" onclick="go(1)">Explore music</button></div>'}`
  );
}
function fanProgress() {
  return `<section class="fanGoals"><h2>Achievements</h2>${fanGoals
    .map(([name, why, , metric, target], id) => {
      const earned = fanData().awards.find((a) => a.id === id),
        count = Math.min(target, goalCount(metric));
      return `<div><div class="flex between"><strong>${name}</strong><small>${earned ? "Earned " + new Date(earned.time).toLocaleDateString("en-GB") : count + " / " + target}</small></div><p>${why}</p><progress aria-label="${name}" value="${count}" max="${target}"></progress></div>`;
    })
    .join("")}</section>`;
}
function annualActivity() {
  const year = new Date().getFullYear();
  const events = fanData().events.filter(
    (e) => new Date(e.time).getFullYear() === year,
  );
  const counts = ["save", "favourite", "follow", "like", "open"].map(
    (t) => events.filter((e) => e.type === t).length,
  );
  const genres = new Map();
  for (const e of events) genres.set(e.genre, (genres.get(e.genre) || 0) + 1);
  return {
    year,
    events,
    counts,
    genres: [...genres].sort((a, b) => b[1] - a[1]),
  };
}
function fanActivity() {
  const { year, counts, events, genres } = annualActivity();
  const verbs = {
    save: "Saved",
    favourite: "Favourited",
    like: "Liked",
    follow: "Followed",
    open: "Opened song link",
  };
  return (
    topbar("My activity") +
    `<h2>${year} so far</h2><p>First actions per item this year on this device. Opening a song link doesn’t confirm a play.</p>
 <div class="activityTotals">${["Songs saved", "Artists favourited", "Artists followed", "Likes", "Song links opened"].map((label, i) => `<div><strong>${counts[i]}</strong><small>${label}</small></div>`).join("")}</div>
 <button class="dark" onclick="navigate('#me/recap')">Share my recap ${icon(17)}</button>
 ${genres.length ? `<h3>Genres by activity</h3>${genres.map(([name, count]) => `<div class="genreBar"><span>${safe(name)}</span><progress max="${events.length}" value="${count}" aria-label="${safe(name)}"></progress>${count}</div>`).join("")}` : ""}
 <h3>Activity history</h3>${
   events
     .map((e) => {
       const [i, j] = e.key.split("-").map(Number);
       return `<button class="row" onclick="${j >= 3 ? "campusRelease(" + j + ")" : "navigate('#" + (j === undefined ? "artist/" + i : "song/" + i + "/" + j) + "')"}"><span class="photo" ${pic(i)}></span><span class="name">${fanLabel(i, j)}<small>${verbs[e.type]} · ${new Date(e.time).toLocaleDateString("en-GB")}</small></span>›</button>`;
     })
     .join("") || "<p>Save a song or follow an artist to get started.</p>"
 }`
  );
}

// The exported artwork contains only the visible summary, never the activity log.
let recapTheme = 0;
function fanRecap() {
  const { year, counts, genres } = annualActivity();
  const [bg, ink, accent] = [
    ["#191815", "#fff8ed", "#ff723a"],
    ["#193b33", "#fff9e9", "#aff29b"],
    ["#38214c", "#fff8fa", "#f6bfe9"],
  ][recapTheme];
  const top = genres[0]?.[0];
  const label = user.fan.name;
  return (
    topbar("My music recap") +
    `<div class="cardview"><svg id="shareart" data-filename="CampusCharts-recap-${year}.png" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 500" width="1080" height="1350" font-family="Arial,sans-serif" fill="${ink}">
 <rect width="400" height="500" fill="${bg}"/>
 <text x="25" y="44" font-size="22" font-weight="900" letter-spacing="-1">CampusCharts</text>
 <text x="375" y="43" font-size="13" text-anchor="end" letter-spacing="2">${safe(user.fan.campus)}</text>
 <text x="22" y="114" font-size="57" font-weight="900" letter-spacing="-3">${year} recap</text>
 <text x="26" y="148" font-size="${Math.min(22, 330 / label.length)}" fill="${accent}" font-weight="700">${safe(label)}</text>
 ${Array.from({ length: 56 }, (_, i) => {
   const h = 12 + Math.abs(Math.sin(i * 0.33) * Math.cos(i * 0.09)) * 92;
   return `<rect x="${6.4 * i + 22}" y="${220 - h / 2}" width="4" height="${h}" rx="2" fill="${accent}"/>`;
 }).join("")}
 <text x="25" y="305" font-size="13" letter-spacing="2">${top ? "TOP GENRE BY ACTIVITY" : "MY MUSIC"}</text>
 <text x="24" y="348" font-size="${Math.min(37, 340 / (top?.length || 12))}" font-weight="bold">${safe(top || "Just getting started")}</text>
 ${["Songs saved", "Favourites", "Follows"].map((s, i) => `<text x="${26 + 122 * i}" y="420" font-size="40" font-weight="bold" fill="${accent}">${counts[i]}</text><text x="${26 + 122 * i}" y="447" font-size="14">${s}</text>`).join("")}
 <text x="25" y="481" font-size="12">Year to date · CampusCharts activity</text></svg>
 <div class="periods">${["Vinyl", "Mint", "Orchid"].map((name, i) => `<button aria-pressed="${recapTheme === i}" onclick="recapTheme=${i};accountPage()">${name}</button>`).join("")}</div>
 <div class="flex"><button id="sharebtn" class="dark" disabled>${icon(17)} Share</button><button class="outline" id="savebtn" disabled>Save PNG</button></div><p id="sharestatus" role="status"></p><button class="reset" onclick="navigate('#me/activity')">View activity ›</button></div>`
  );
}
