// Library and profile data have independent storage keys. If storage fails, changes stay in memory.
function saveLibrary() {
  try {
    localStorage.setItem(
      "cc.library",
      JSON.stringify({ following, reactions }),
    );
  } catch {}
}
try {
  const saved = JSON.parse(localStorage.getItem("cc.library"));
  if (saved) {
    following = saved.following;
    Object.assign(reactions, saved.reactions);
  }
} catch {}

// Fan and artist identities coexist. Metric, time range and card style are temporary UI selections.
const defaults = {
  fan: {
    name: "Tomi Ajaka",
    campus: "FUTA",
    bio: "Always looking for new voices on campus.",
    status: "",
  },
  artist: {
    name: "Kayo",
    campus: "FUTA",
    bio: bios[0],
    status: "Student",
    genre: genre[0],
  },
  links: {},
  public: true,
};
let user = structuredClone(defaults),
  role = "fan",
  metric = 0,
  span = 0,
  styleIndex = 0;
try {
  user = JSON.parse(localStorage.getItem("cc.profiles.v1")) || structuredClone(defaults);
  role = localStorage.getItem("cc.view") === "artist" ? "artist" : "fan";
} catch {}
function saveUser() {
  try {
    localStorage.setItem("cc.profiles.v1", JSON.stringify(user));
    localStorage.setItem("cc.view", role);
    return true;
  } catch { return false; }
}

// Escape raw profile text before inserting it into HTML. Keep stored form values unescaped.
const safe = (s) =>
  String(s)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
const initials = () =>
  user.fan.name
    .split(/\s+/)
    .slice(0, 2)
    .map((s) => s[0])
    .join("")
    .toUpperCase();
function avatar() {
  if(signedOut)return icon(16);
  if(user[role].photo)return profileImage();
  return role === "fan"
    ? safe(initials())
    : `<span class="photo" ${pic(0)}></span>`;
}
function profile() {
  if (location.hash !== "#me") navigate("#me");
}

// Normalize both roles to [title, explanation, medal index] for trophies and sharing.
function prizes() {
  return role === "artist"
    ? awards.map(([title, , desc], i) => [title, desc, i])
    : earnedMedals();
}
paths.push(
  "M12 2L15 5L19 5L19 9L22 12L19 15L19 19L15 19L12 22L9 19L5 19L5 15L2 12L5 9L5 5L9 5ZM15 12A3 3 0 1 1 9 12A3 3 0 1 1 15 12",
  "M4 16L16 4L20 8L8 20L3 21ZM13 7L17 11",
  "M5 10H19V21H5ZM8 10V7A4 4 0 0 1 16 7V10M12 14V17",
  "M12 16V3M7 8L12 3L17 8M4 13V21H20V13",
  "M5 19L19 5M6 5H19V18",
);
function topbar(title) {
  return `<div class="flex between accountbar"><button onclick="back()" aria-label="Back">${icon(8)}</button><strong>${title}</strong>${title === "My profile" ? '<button aria-label="Settings" onclick="navigate(\'#me/settings\')">' + icon(14) + "</button>" : "<span></span>"}</div>`;
}
function menu(label, sub, target, ic = 13) {
  return `<button class="row" onclick="navigate('${target}')">${icon(ic)}<span class="name">${label}<small>${sub}</small></span><span class="arrow">›</span></button>`;
}
function switchUser(r) {
  role = r;
  saveUser();
  route();
}
function trophies(all) {
  let items = prizes();
  return `<section><div class="flex between"><h2>My medals <small>${items.length}</small></h2>${!all && items.length > 3 ? `<button class="reset" onclick="navigate('#me/medals')">See all ›</button>` : ""}</div>
 <div class="medals">${items
   .slice(0, all ? items.length : 3)
   .map(
     ([name, , id], i) =>
       `<button onclick="navigate('#me/share/${i}')">${medal(id)}<span>${name}</span></button>`,
   )
   .join("")}</div>
 <button class="sharelink" onclick="navigate('#me/share/0')">${icon(17)} Share a medal</button></section>`;
}

// The active role determines which dashboard controls and summary sections appear.
function dashboard() {
  const artist = role === "artist", u=user[role];
  return (
    topbar("My profile") +
    `<div class="accountgrid"><div class="identity">
 ${artist&&u.cover?coverImage():""}<div class="accounthead">${u.photo?profileImage():artist ? `<div class="photo" ${pic(0)}></div>` : `<div class="monogram">${safe(initials())}</div>`}
 <div><h1>${safe(u.name)}</h1><p>${safe(u.campus)}${artist ? " · "+safe(u.genre) : u.status ? " · "+safe(u.status) : ""}</p></div></div>
 <p class="bio">${safe(u.bio)}</p>
 <div class="flex accountactions"><button class="dark" onclick="navigate('#me/edit')">${icon(15)} Edit profile</button>${artist ? `<button class="outline" onclick="navigate('#artist/0')">Public profile ${icon(13)}</button>` : `<button class="outline" onclick="go(2)">Following · ${following.length}</button>`}</div>
 ${artist?'<button class="analyticsEntry" onclick="navigate(\'#me/analytics\')">'+icon(0)+' Artist analytics <span>↗</span></button>':""}
 <div class="roleview"><small>Preview as</small><div class="toggle">${["fan", "artist"].map((r) => `<button class="${r === role ? "selected" : ""}" onclick="switchUser('${r}')">${r === "fan" ? "Fan" : "Artist"}</button>`).join("")}</div></div></div>
 <div class="accountbody">${artist ? studioHome() : fanDashboard()}${artist ? '<section id="stats">' + stats() + "</section>" : ""}
 ${trophies(false)}
 ${artist ? `<details><summary>Public profile links</summary><p>These links do not verify ownership.</p><div class="connections">${connections()}</div></details>`  : fanProgress()}
 <button class="outline logout" onclick="logout()"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M10 4H4v16h6M9 12h12m-5-5 5 5-5 5"/></svg>Log out</button></div></div>`
  );
}

// Sample series are indexed by metric, then time range. Each series needs at least two distinct values.
function stats() {
  const series = [
    [
      Array.from({length:4},(_,k)=>place(0,null,0,3-k)),
      Array.from({length:12},(_,k)=>place(0,null,0,11-k)),
    ],
    [overviewTrend(7,"followers"),overviewTrend(84,"followers")],
    [overviewTrend(7,"likes"),overviewTrend(84,"likes")],
  ];

  // Smaller ranks are better. Reverse both the change indicator and vertical scale for rank.
  let vals = series[metric][span],
    last = vals.at(-1),
    diff = (last - vals.at(-2)) * (metric ? 1 : -1),
    high = Math.max(...vals),
    low = Math.min(...vals);
  let pts = vals.map((v, i) => [
    10 + (310 * i) / (vals.length - 1),
    12 + (90 * (metric ? high - v : v - low)) / Math.max(1,high - low),
  ]);
  let path = "M" + pts.map((a) => a.join(",")).join(" L");
  return `<div class="flex between"><h2>Performance</h2><select aria-label="Date range" onchange="span=+this.value;updateStats()"><option value="0">${metric?"7 days":"4 weeks"}</option><option value="1" ${span ? "selected" : ""}>12 weeks</option></select></div>
 <div class="metrics">${["National rank", "Followers", "Song likes"].map((s, i) => `<button aria-pressed="${i === metric}" onclick="metric=${i};updateStats()">${s}<strong>${i === 0 ? "#" : ""}${series[i][span].at(-1).toLocaleString("en")}</strong></button>`).join("")}</div>
 <small>Sample data · Song likes per ${span?"week":"day"}</small><button class="reset" onclick="navigate('#artist/0')">Explore chart history ›</button><div class="trend"><div class="flex between"><strong>${["National rank", "Total followers", "Song likes"][metric]}</strong><small class="${diff<0?"down":"up"}">${diff<0?"↓":diff>0?"↑":"—"} ${Math.abs(diff)} vs ${span||!metric ? "last week" : "yesterday"}</small></div>
 <svg viewBox="0 0 340 118" role="img" aria-label="${vals.join(", ")}"><defs><linearGradient id="fade" x2="0" y2="1"><stop stop-color="#ff611f" stop-opacity=".24"/><stop offset="1" stop-color="#ff611f" stop-opacity="0"/></linearGradient></defs>
 ${[12, 57, 102].map((y) => `<path d="M10 ${y}H320" stroke="#e9e5df" stroke-dasharray="4 4"/>`).join("")}
 <path d="${path}V114H10Z" fill="url(#fade)"/><path d="${path}" fill="none" stroke="#ee5317" stroke-width="3" stroke-linejoin="round"/>
 ${pts.map(([x, y], i) => `<circle cx="${x}" cy="${y}" r="4" fill="white" stroke="#ee5317" stroke-width="2"><title>${vals[i]}</title></circle>`).join("")}</svg>
 <div class="flex between"><small>${metric ? "" : "#"}${vals[0].toLocaleString("en")} · ${span ? "28 Sep" : metric?"8 Dec":"23 Nov"}</small><small>14 Dec · ${metric ? "" : "#"}${last.toLocaleString("en")}</small></div></div>`;
}
function updateStats() {
  $("#stats").innerHTML = stats();
}

// Service labels and accepted hostnames are paired by index. Connections store public links.
const services = [
  "Spotify",
  "Apple Music",
  "YouTube Music",
  "SoundCloud",
  "Audiomack",
];
const hosts = [
  "spotify.com",
  "apple.com",
  "youtube.com",
  "soundcloud.com",
  "audiomack.com",
];
function connections() {
  return services
    .map(
      (s, i) =>
        `<button class="row" onclick="connect(${i})"><b class="service s${i}">${["≋", "♫", "▶", "☁", "〽"][i]}</b><span class="name">${s}</span><span class="linkstate">${user.links[s] ? "Manage" : "＋ Link"}</span></button>`,
    )
    .join("");
}
function connect(i) {
  const s = services[i],
    link = user.links[s];
  show(`<h2>${s}</h2><p>Preview only. This saves a public profile link on this device.</p><form id="connection"><label>Artist profile URL<input required type="url" value="${safe(link || "")}" placeholder="https://${hosts[i]}/…"></label>
 <button class="dark">Save link</button>${link ? '<button type="button" class="unlink">Remove link</button>' : ""}</form>`);
  const form = $("#connection"),
    field = form.querySelector("input");
  field.oninput = () => field.setCustomValidity("");
  form.onsubmit = (e) => {
    e.preventDefault();
    const url = new URL(field.value);
    if (
      url.protocol !== "https:" ||
      url.username ||
      url.password ||
      !(url.hostname === hosts[i] || url.hostname.endsWith("." + hosts[i])) ||
      url.pathname === "/"
    ) {
      field.setCustomValidity(
        "Enter a public HTTPS profile link on " + hosts[i],
      );
      field.reportValidity();
      return;
    }
    user.links[s] = url.href;
    saveUser();
    modal.close();
    $(".connections").innerHTML = connections();
  };
  if (link)
    form.querySelector(".unlink").onclick = () => {
      delete user.links[s];
      saveUser();
      modal.close();
      $(".connections").innerHTML = connections();
    };
}
function editProfile() {
  const u = user[role];
  return (
    topbar("Edit profile") +
    `<form id="edituser">${photoFields()}<label>${role === "artist" ? "Stage name" : "Display name"}<input name="name" required maxlength="28" value="${safe(u.name)}"></label>
 ${campusPicker(u.campus)}
 ${role === "artist" ? `<label>Genre<input name="genre" required maxlength="24" value="${safe(u.genre)}"></label>` : `<label>Campus status<select name="status"><option value="">Not specified</option><option ${u.status === "Student" ? "selected" : ""}>Student</option><option ${u.status === "Alumni" ? "selected" : ""}>Alumni</option></select></label>`}
 <label>About me<textarea name="bio" maxlength="190" rows="5">${safe(u.bio)}</textarea></label><button class="dark">Save changes</button></form>`
  );
}


// Reaction keys encode the route segments, e.g. song-2-0 becomes #song/2/0.
function library(kind) {
  const song = kind === "likes";
  const items = Object.keys(reactions).filter(
    (k) => reactions[k] === 1 && k.startsWith(song ? "song-" : "artist-"),
  );
  return (
    topbar(song ? "Liked songs" : "Liked artists") +
    (items
      .map((k) => {
        const [, i, j] = k.split("-").map(Number);
        return `<button class="row" onclick="navigate('#${k.replaceAll("-", "/")}')"><span class="photo" ${pic(i)}></span><span class="name">${song ? tracks[i][j] : safe(names[i])}<small>${song ? safe(names[i]) : school(i)}</small></span>${icon(13)}</button>`;
      })
      .join("") ||
      '<p class="empty">Tap Like on a ' +
        (song ? "song" : "profile") +
        ' to save it here.</p><button class="dark" onclick="go(0)">Explore charts</button>')
  );
}

// Resolve #me/<tab>/<id> and attach form or export handlers only after the screen exists.
function accountPage() {
  const [, tab, id] = location.hash.split("/");
  document
    .querySelectorAll("nav .active")
    .forEach((n) => n.classList.remove("active"));
  document.title = "My profile • CampusCharts";
  const screens = {
    analytics:()=>artistAnalytics(id),
    library:()=>fanLibrary(id),recap:fanRecap,activity:fanActivity,
    notifications:()=>notificationCentre(id==="unread"),
    alerts:notificationPreferences,
    submit:()=>studioPage("submit",id),
    connect:()=>studioPage("connect"), add:()=>studioPage("add",id), release:()=>studioPage("release",id),
    settings,
    edit: editProfile,
    security:accessSettings, privacy:privacySettings,sessions:sessionSettings,delete:deleteScreen,become:artistSetup,
    medals: () => topbar("Medal collection") + trophies(true)+(role==="fan"?fanProgress():""),
    share: () => shareScreen(prizes()[id] ? Number(id) : 0),
    likes: () => library(tab),
    artists: () => library(tab),
  };
  $("main").innerHTML =
    `<article class="account ${tab && tab!=="analytics" ? "narrow" : ""}">${Object.hasOwn(screens, tab) ? screens[tab]() : dashboard()}</article>`;
  if (tab === "edit")
    $("#edituser").onsubmit = (e) => {
      e.preventDefault();
      const form = e.currentTarget,
        values = Object.fromEntries(new FormData(form));
      for (let k of Object.keys(values)) {
        values[k] = values[k].trim();
        if (k !== "bio" && k !== "status" && !values[k]) {
          form.elements[k].focus();
          return;
        }
      }
      const original=user[role];
      user[role]={...original,...values,...imageDraft};
      if(!saveUser()){user[role]=original;return show("<h2>Could not save</h2><p>Browser storage may be full. Remove a photo or free space and retry.</p>")}
      back();
    };
  if (tab === "share" || tab === "recap")
    prepareCard().catch(
      () =>
        ($("#sharestatus").textContent =
          "Could not prepare the image. Try another style."),
    );
}
