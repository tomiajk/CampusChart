// Local artist studio. Song IDs are stable array positions; the first three correspond
// to the chart fixtures. A provider account and a release URL have separate lifecycles.
const providers = [
  ["Spotify", "Track links only. No play or like counts."],
  ["Apple Music", "Track links only. No play or like counts."],
  [
    "YouTube / YouTube Music",
    "Channel, videos, views, visible likes and comments.",
  ],
  ["SoundCloud", "Profile, tracks, plays, likes and reposts."],
  [
    "Audiomack",
    "Plays and favourites when API access is approved. Paste a link for now.",
  ],
];
const sampleTracks = [
  {
    p: 2,
    key: "sample-yt-0",
    title: "After Hours",
    stats: ["18,420", "Hidden", "126"],
  },
  {
    p: 2,
    key: "sample-yt-1",
    title: "City Lights",
    stats: ["4,810", "319", "Unavailable"],
  },
  {
    p: 2,
    key: "sample-yt-2",
    title: "Night Bus",
    stats: ["3,901", "241", "18"],
  },
  {
    p: 3,
    key: "sample-sc-0",
    title: "After Hours",
    stats: ["9,230", "732", "81"],
  },
  {
    p: 3,
    key: "sample-sc-1",
    title: "Night Bus",
    stats: ["1,305", "91", "12"],
  },
];
function studio() {
  return (user.studio ??= {
    campus: user.artist.campus,
    states: ["Link only", "Link only", "Connected", "Expired", "Coming soon"],
    songs: tracks[0].map((title, i) => ({
      title,
      versions: i ? [] : [sampleTracks[0], sampleTracks[3]],
    })),
  });
}
const isStudent = () => studio().campus === user.artist.campus;
const badge = (p) =>
  `<span class="service s${p}" aria-hidden="true">${["≋", "♫", "▶", "☁", "〽"][p]}</span>`;
function studioHome() {
  return `<section class="studio"><div class="flex between"><h2>My music</h2><button class="dark" onclick="navigate('#me/add')">＋ Add song</button></div>
 <p class="sample">Artist demo · Sample data</p>
 <button class="row" onclick="studentDemo()">${icon(5)}<span class="name">${safe(user.artist.campus)} · ${isStudent() ? "Student verified" : "Verification required"}<small>Preview student verification</small></span>›</button>
 ${menu("Connect platforms", "Manage optional account access", "#me/connect", 16)}
 ${studio()
   .songs.map(
     (s, i) =>
       `<button class="row" onclick="navigate('#me/release/${i}')"><span class="photo c${i % 3}" ${pic(0)}></span><span class="name">${safe(s.title)}<small>${releaseState(s, i)} · ${s.versions.length ? s.versions.length + " linked · " + s.versions.filter((v) => v.pending).length + " pending links" : "No links yet"}</small></span>›</button>`,
   )
   .join("")}</section>`;
}
function studentDemo() {
  show(
    `<h2>Student verification</h2><p>${names[0]} · ${safe(user.artist.campus)}</p><p>Simulate a campus check. No student records are requested.</p><button class="dark" onclick="toggleVerification()">${isStudent() ? "Preview unverified" : "Simulate approval"}</button>`,
  );
}
function studioPage(tab, id) {
  if (role !== "artist")
    return (
      topbar("My music") +
      '<button class="dark" onclick="switchUser(\'artist\')">Preview as artist</button>'
    );
  const n = /^\d+$/.test(id) && studio().songs[+id] ? +id : null;
  const title = {
    connect: "Connect platforms",
    add: "Add song",
    release: "Song detail",
    submit: "Release details",
  }[tab];
  document.title = title + " • CampusCharts";
  return (
    topbar(title) +
    `<div class="studio"><div class="sample">Prototype · Sample data · No live connections</div>
 ${
   !isStudent() && tab !== "release"
     ? '<h2>Verify your campus first</h2><p>Student verification is separate from artist account access.</p><button class="dark" onclick="studentDemo()">Check student status</button>'
     : tab === "connect"
       ? connectionList()
       : tab === "add"
         ? addSong(n)
         : tab === "submit"
           ? releaseEditor(n)
           : n === null
             ? studioHome()
             : release(n)
 }</div>`
  );
}
function connectionList() {
  return `<h2>Artist accounts</h2><p>Connecting is optional and confirms account control. Link songs separately. Neither action earns chart points.</p>
 ${providers
   .map(([name, description], p) => {
     const state = studio().states[p],
       active = state === "Connected",
       expired = state === "Expired";
     return `<div class="platformCard"><div class="flex">${badge(p)}<strong>${name}</strong></div><b class="status ${active ? "ok" : ""}">${state}${active || expired ? " · " + names[0] : ""}</b><p>${description}</p>
 <div class="actions">${p === 2 || p === 3 ? `${active ? "" : `<button class="dark" onclick="consent(${p})">${expired ? "Reconnect" : "Connect"}</button>`}${active || expired ? `<button class="outline" onclick="disconnect(${p})">Disconnect</button>` : ""}${active ? `<button class="reset" onclick="changeConnection(${p},'Expired')">Simulate expiry</button>` : ""}` : `<button class="outline" onclick="navigate('#me/add')">Add song link</button>`}</div></div>`;
   })
   .join(
     "",
   )}<button class="dark wide" onclick="navigate('#me/add')">Add song</button>`;
}
function consent(p) {
  show(`<h2>${providers[p][0]}</h2><p>Demo only · ${p === 2 ? "Google OAuth" : "SoundCloud OAuth"} for ${names[0]}. No password or real access required.</p><p>Read access: ${providers[p][1]}</p>
 <button class="dark" onclick="changeConnection(${p},'Connected')">Simulate approval</button><button class="reset" onclick="show('<h2>Permission denied</h2><p>No access granted. Retry or paste a song link.</p>')">Simulate denial</button>`);
}
function disconnect(p) {
  show(
    `<h2>Disconnect ${providers[p][0]}?</h2><p>Song links stay in your library. Account imports and statistics will be unavailable.</p><button class="dark" onclick="changeConnection(${p},'Not connected')">Confirm disconnect</button>`,
  );
}
function changeConnection(p, state) {
  studio().states[p] = state;
  saveUser();
  route();
}

// Compare canonical platform IDs rather than share URLs and tracking parameters.
// This checks URL shape only. A pasted link never proves that the artist owns a track.
function trackLink(raw) {
  let u;
  try {
    u = new URL(raw);
  } catch {
    return null;
  }
  if (u.protocol !== "https:" || u.username || u.password || u.port)
    return null;
  const host = u.hostname.replace(/^www\./, ""),
    path = u.pathname.replace(/\/$/, "");
  let p, id;
  if (host === "open.spotify.com") {
    p = 0;
    id = path.match(/^\/(?:intl-[a-z]+\/)?track\/([A-Za-z0-9]{22})$/)?.[1];
  }
  if (host === "music.apple.com") {
    p = 1;
    id =
      path.match(/^\/(?:[a-z]{2}\/)?song\/(?:[^/]+\/)?(\d+)$/)?.[1] ||
      (/\/album\/[^/]+\/\d+$/.test(path) &&
        u.searchParams.get("i")?.match(/^\d+$/)?.[0]);
  }
  if (
    ["youtube.com", "music.youtube.com", "m.youtube.com", "youtu.be"].includes(
      host,
    )
  ) {
    p = 2;
    id =
      host === "youtu.be"
        ? path.slice(1)
        : path === "/watch"
          ? u.searchParams.get("v")
          : path.match(/^\/(?:shorts|embed)\/([^/]+)$/)?.[1];
    if (!/^[\w-]{11}$/.test(id || "")) return null;
  }
  if (
    host === "soundcloud.com" &&
    /^\/(?!discover\/|search\/|you\/|sets\/)[\w-]+\/(?!sets$|likes$|reposts$|tracks$)[\w-]+$/.test(
      path,
    )
  ) {
    p = 3;
    id = path.toLowerCase();
  }
  if (host === "audiomack.com" && /^\/[\w-]+\/song\/[\w-]+$/.test(path)) {
    p = 4;
    id = path.toLowerCase();
  }
  if (!id) return null;
  return { p, key: p + ":" + id, url: u.href, pending: true };
}
function addSong(target) {
  const choices = sampleTracks
    .map((t, i) =>
      studio().states[t.p] === "Connected"
        ? `<button class="row" onclick="previewTrack(sampleTracks[${i}],${target})">${badge(t.p)}<span class="name">${t.title}<small>${services[t.p]} · Sample</small></span>›</button>`
        : "",
    )
    .join("");
  return `<h2>${target === null ? "Link a track" : safe(studio().songs[target].title)}</h2>
 ${target === null ? '<button class="outline wide" onclick="navigate(\'#me/submit\')">Enter details without a link</button>' : ""}
 <form onsubmit="event.preventDefault();previewTrack(trackLink(this.elements.url.value),${target})">
 <label>Paste a song or video link<input name="url" required type="url" placeholder="https://…" /></label>
 <p>Use a full track URL, including for YouTube Topic uploads. Artist pages and playlists won’t work.</p>
 <button class="dark wide">Preview link</button></form>
 <h3>From connected accounts</h3>${choices || "<p>No connected accounts.</p>"}${studio().states.includes("Expired") ? "<p>Expired connection · Reconnect to import tracks.</p>" : ""}
 <button class="reset" onclick="navigate('#me/connect')">Manage connections ›</button>`;
}
function previewTrack(track, target) {
  if (!track)
    return show(
      "<h2>Wrong link</h2><p>Use a public HTTPS track URL from a supported platform. Expand shortened share links first.</p>",
    );
  const songs = studio().songs;
  const duplicate = songs.findIndex((s) =>
    s.versions.some((v) => v.key === track.key),
  );
  if (duplicate >= 0)
    return show(
      `<h2>Already linked</h2><p>This version belongs to ${safe(songs[duplicate].title)}.</p><button class="dark" onclick="navigate('#me/release/${duplicate}')">View song</button>`,
    );
  const match = songs.findIndex(
    (s) => s.title.toLowerCase() === track.title?.toLowerCase(),
  );
  const selected = match >= 0 ? match : (target ?? -1);
  show(`<div class="studio"><h2>Preview match</h2><div class="platformCard"><div class="flex">${badge(track.p)}<strong>${providers[track.p][0]}</strong></div>
 ${track.pending ? `<p>${safe(track.url)}</p><b class="status">Ownership not verified</b><p>URL format only. No metadata was fetched. Choose the correct song for review.</p>` : `<p>${track.title} · ${names[0]}</p><b class="status ok">Sample account match</b>`}</div>
 <form id="matchSong"><label>CampusCharts song<select name="song"><option value="-1">Create new song</option>${songs.map((s, i) => `<option value="${i}" ${selected === i ? "selected" : ""}>${safe(s.title)}</option>`).join("")}</select></label>
 <label id="newTitle">Song title<input name="title" maxlength="80" value="${safe(track.title || "")}"></label>
 <p>Confirming a version saves it to your library. Review release details separately before publishing.</p>
 <button class="dark">${track.pending ? "Submit for review" : "Confirm link"}</button></form></div>`);
  const form = $("#matchSong"),
    choice = form.elements.song,
    field = form.elements.title;
  choice.onchange = () => {
    field.required = choice.value === "-1";
    $("#newTitle").hidden = !field.required;
    field.setCustomValidity("");
  };
  choice.onchange();
  field.oninput = () => field.setCustomValidity("");
  form.onsubmit = (e) => {
    e.preventDefault();
    let id = +choice.value;
    if (id === -1) {
      const title = field.value.trim();
      if (
        !title ||
        songs.some((s) => s.title.toLowerCase() === title.toLowerCase())
      ) {
        field.setCustomValidity(
          "Enter a new title or select the existing song.",
        );
        return field.reportValidity();
      }
      id = songs.push({ title, versions: [] }) - 1;
    }
    songs[id].versions.push({ ...track });
    saveUser();
    navigate("#me/release/" + id);
  };
}

function release(id) {
  const s = studio().songs[id];
  return `<div class="releaseCover photo c${id % 3}" ${pic(0)}><div><h2>${safe(s.title)}</h2>${names[0]}</div></div>
 <div class="actions"><button class="dark" onclick="navigate('#me/add/${id}')">＋ Link version</button><button class="outline" onclick="navigate('#me/connect')">Connections</button></div>
 <button class="reset" onclick="navigate('#me/analytics/${id}')">View song analytics ›</button>
 ${submissionCard(id)}
 ${versionCards(id)}
 <button class="reset" onclick="reportCredit(${id})">Report incorrect attribution</button>
 <button class="reset" onclick="navigate('#me')">My music ›</button>`;
}
function versionCards(id) {
  const versions = studio().songs[id].versions;
  return `<section class="studio"><h2>Platform versions</h2><p>Sample data · Platform statistics do not affect chart positions.</p>
 ${
   versions
     .map((v, i) => {
       const state = studio().states[v.p];
       const metrics =
         v.p === 2
           ? ["Views", "Likes", "Comments"]
           : ["Plays", "Likes", "Reposts"];
       const available = !v.pending && v.stats && state === "Connected";
       const reason = v.pending
         ? "Ownership not verified · Pending review"
         : v.p < 2
           ? "Link only · No public play or like counts"
           : state === "Expired"
             ? "Connection expired · Reconnect for stats"
             : state === "Not connected"
               ? "Account disconnected"
               : "Stats unavailable";
       return `<div class="platformCard"><div class="flex">${badge(v.p)}<strong>${providers[v.p][0]}</strong></div>
 ${v.url ? `<p>${safe(v.url)}</p>` : ""}
 ${available ? `<dl>${metrics.map((label, k) => `<div><dt>${label}</dt><dd>${v.stats[k] ?? "Unavailable"}</dd></div>`).join("")}</dl>` : `<p>${reason}</p>`}
 <small>Last updated · ${available ? "16 Dec 2026, 10:30 WAT (sample)" : "Unavailable"}</small>
 <div class="actions">${v.url ? `<a class="outline" href="${safe(v.url)}" rel="noopener noreferrer" target="_blank">Listen ↗</a>` : `<button class="outline" onclick="show('<h2>Sample track</h2><p>This fictional track has no audio. A pasted link opens the actual platform.</p>')">Listen · demo</button>`}
 ${v.pending ? `<button class="reset" onclick="reviewVersion(${id},${i})">Preview review</button>` : ""}
 <button class="reset" onclick="removeVersion(${id},${i})">Unlink</button></div></div>`;
     })
     .join("") ||
   "<p>No versions linked yet. Add a song link or import a track.</p>"
 }</section>`;
}
function reviewVersion(id, i) {
  show(`<h2>Ownership review</h2><p>Demo only. No platform or reviewer has checked this track. Approval keeps the link without inventing statistics.</p>
 <button class="dark" onclick="approveVersion(${id},${i})">Simulate approval</button>`);
}
function removeVersion(id, i) {
  show(
    `<h2>Unlink this version?</h2><p>The CampusCharts song and its other versions stay in your library.</p><button class="dark" onclick="studio().songs[${id}].versions.splice(${i},1);saveUser();route()">Confirm unlink</button>`,
  );
}
