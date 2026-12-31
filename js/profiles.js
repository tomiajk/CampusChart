// Profile fixtures share the chart IDs. Track zero is the song on the main chart.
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
const tracks = songs.map((s, i) => [
  s,
  ...[
    ["City Lights", "On My Way"],
    ["Palm Trees", "Moonlight"],
    ["Next Stop", "Free Fall"],
    ["High Tide", "Every Night"],
    ["Silhouette", "Hold On"],
    ["Level Up", "Rush Hour"],
    ["Open Road", "Sunday"],
    ["Stay Close", "Breathe"],
    ["Gold Dust", "Daybreak"],
  ][i],
]);
const reactions = {},
  listeners = [1840, 1723, 1643, 1355, 1031, 977, 863, 745, 503];
paths.push(
  "M20 12H4M11 5L4 12L11 19",
  "M5 12H19M12 5V19",
  "M5 12L10 17L20 6",
  "M7 10L11 5V2Q15 2 14 9H20Q22 9 21 13L19 20Q19 21 17 21H7ZM3 10H7V21H3Z",
  "M9 5L9 19L20 12Z",
  "M6 18L18 6M7 6H18V17",
);

// Persist the updated library and refresh only the artist action area.
function follow(i) {
  following = following.includes(i)
    ? following.filter((n) => n !== i)
    : [...following, i];
  saveLibrary();
  if(following.includes(i)) logFanAction("follow",i);
  $("#fan").innerHTML = fanButtons(i);
}

// A missing track index means an artist reaction. Zero is a valid track index.
function reactionButtons(i, j) {
  const song = j !== undefined,
    kind = song ? "song" : "artist",
    id = song ? "song-" + i + "-" + j : "artist-" + i;
  const likes = song ? 248 - i * 17 - j * 31 : 316 - i * 23;
  return [1, -1]
    .map((value) => {
      const label = value === 1 ? "Like" : "Dislike",
        active = reactions[id] === value;
      return `<button class="outline ${value === -1 ? "dislike" : ""}" aria-label="${label} ${kind}" aria-pressed="${active}" onclick="react(this,'${id}',${value})">${icon(11)} ${song ? label : ""} ${value === 1 ? `<span aria-live="polite">${likes + Number(active)}</span>` : ""}</button>`;
    })
    .join("");
}

// Values are +1, -1 or neutral (0). Tapping the active reaction clears it.
function react(button, id, value) {
  const previous = reactions[id],
    next = previous === value ? 0 : value;
  reactions[id] = next;
  saveLibrary();
  if(next===1) logFanAction("like",id.split("-").slice(1).join("-"));
  const [like, dislike] = button.parentElement.querySelectorAll(
    '[aria-label^="Like"],[aria-label^="Dislike"]',
  );
  like.setAttribute("aria-pressed", next === 1);
  dislike.setAttribute("aria-pressed", next === -1);
  const count = like.querySelector("span");

  // Adjust the visible count only when crossing into or out of the liked state.
  count.textContent =
    Number(count.textContent) + Number(next === 1) - Number(previous === 1);
}
function fanButtons(i) {
  const on = following.includes(i);
  return `<div class="fanbuttons"><button class="${on ? "outline" : "dark"}" aria-pressed="${on}" onclick="follow(${i})">${icon(on ? 10 : 9)} ${on ? "Following" : "Follow"}</button>
 ${reactionButtons(i)}</div>
 ${collectButton(i)}<p class="bio">${i===0&&user.hideBio?"":bios[i]}</p><p class="fans">${(listeners[i] + Number(on)).toLocaleString("en")} followers</p>`;
}

// Each award stores a label, tier and explanation. Collections reference these rows by index.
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
function collection(i) {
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

// Build inline SVG for both profile badges and the downloadable share card.
function medal(n) {
  const [hi, mid, low, ink] = [
    ["fff5ba", "ffbe31", "b15100", "753100"],
    ["fff7ac", "ffcc48", "bb7400", "824500"],
    ["fff", "d6dfe9", "8997ab", "445467"],
    ["ffdfb5", "dc985e", "985232", "69341a"],
    ["f4e7ff", "c6a1ff", "8650ce", "502583"],
    ["bcf7f0", "54d5c1", "198878", "0a5049"],
  ][n];
  const id = "metal" + n;
  return `<svg class="medal" viewBox="0 0 100 100" aria-hidden="true">
 <defs><linearGradient id="${id}" x2=".85" y2="1"><stop stop-color="#${hi}"/><stop offset=".45" stop-color="#${mid}"/><stop offset=".6" stop-color="#${hi}"/><stop offset="1" stop-color="#${low}"/></linearGradient></defs>
 <g fill="#${low}"><path d="M32 56L17 91L34 86L43 98L54 62M68 56L83 91L66 86L57 98L46 62"/></g>
 ${n === 0 ? '<path fill="#ffb21b" stroke="#ba6200" d="M50 1L60 11L74 8L78 22L92 26L89 41L99 51L87 61L87 75L71 76L61 89L50 81L39 89L29 76L13 75L13 61L1 51L11 41L8 26L22 22L26 8L40 11Z"/>' : ""}
 <circle cx="50" cy="44" r="35" fill="#${low}"/><circle cx="50" cy="41" r="34" fill="url(#${id})" stroke="#${low}" stroke-width="2"/>
 <circle cx="50" cy="41" r="28" fill="none" stroke="#${low}" stroke-width="1.5"/>
 <g fill="#${ink}">${n === 0 ? '<path d="M29 30L41 39L50 23L59 39L71 30L65 52H35ZM36 55H64V59H36Z"/>' : n === 4 ? '<path d="M50 19L57 34L74 36L61 48L64 64L50 56L36 64L39 48L26 36L43 34Z"/>' : `<text x="50" y="54" text-anchor="middle" font-size="37" font-weight="900">${n === 5 ? "8" : n}</text>`}</g>
 ${n === 0 ? '<path fill="#fff9d1" d="M79 7L82 17L92 20L82 23L79 33L76 23L66 20L76 17ZM19 49L22 56L29 59L22 62L19 69L16 62L9 59L16 56Z"/>' : ""}</svg>`;
}
function awardList(i, all = false) {
  const ids = collection(i);
  return `<section class="awards"><div class="between flex"><h2>${all ? "All medals" : "Medals"} <small>${ids.length}</small></h2>${!all && ids.length > 3 ? `<button class="reset" onclick="navigate('#medals/${i}')">See all ›</button>` : ""}</div>
 <div class="medals">${ids
   .slice(0, all ? ids.length : 3)
   .map(
     (n) =>
       `<button onclick="awardInfo(${i},${n})">${medal(n)}<span>${awards[n][0]}</span></button>`,
   )
   .join("")}</div></section>`;
}

// Rename the gradient in the dialog to avoid colliding with the badge behind it.
function awardInfo(i, n) {
  const [label, tier, why] = awards[n];
  show(
    `<div class="award-detail">${medal(n).replaceAll("metal", "large")}<h2>${label}</h2><p>${tier} · ${names[i]} · ${school(i)}</p><p>${why}</p><button class="dark" onclick="modal.close()">Done</button></div>`,
  );
}

// Use saved links on the editable artist profile. Other profiles and tracks use service searches.
function platforms(i, j) {
  if(i===0 && j!=null && role==="artist" && !signedOut && identity && studio().songs[j]?.versions.length) return versionCards(j);
  if (i === 0 && !user.hideLinks && j == null && Object.keys(user.links).length) {
    const links = services
      .map((s, n) =>
        user.links[s]
          ? `<a class="direct" href="${safe(user.links[s])}" target="_blank" rel="noopener noreferrer"><b class="service s${n}">${["≋", "♫", "▶", "☁", "〽"][n]}</b>${s} ${icon(13)}</a>`
          : "",
      )
      .join("");
    return `<section class="platforms"><h2>Discography</h2>${links}</section>`;
  }
  const q = encodeURIComponent(
    (i === 0 ? user.artist.name : names[i]) +
      (j == null ? "" : " " + tracks[i][j]),
  );
  return `<section class="platforms" data-track="${j==null?"":i+"-"+j}"><h2>${j == null ? "Find the discography" : "Find this song"}</h2><p>Search by ${j == null ? "artist name" : "artist and title"} on your platform.</p>
 <div class="flex"><a href="https://open.spotify.com/search/${q}" target="_blank" rel="noopener"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="12" fill="#1ed760"/><path d="M5 8Q12 6 19 9M6 12Q12 10 18 13M7 16Q12 14 17 17" fill="none" stroke="#111" stroke-linecap="round" stroke-width="2"/></svg>Spotify ${icon(13)}</a>
 <a href="https://music.apple.com/ng/search?term=${q}" target="_blank" rel="noopener"><svg viewBox="0 0 24 24"><rect width="24" height="24" rx="6" fill="#fb375a"/><path fill="white" d="M9 6L18 4V16C18 20 12 20 13 17Q13 15 16.5 15V8L10.5 9V18C10.5 21 5 22 5 19Q5 16 9 16Z"/></svg>Apple Music ${icon(13)}</a></div></section>`;
}
function chartSongs(i, exclude = -1) {
  return `<section class="songs"><h2>${exclude < 0 ? "Top charting songs" : "More by " + names[i]}</h2>${tracks[i].map((name, j) => (j === exclude ? "" : `<button class="row" onclick="navigate('#song/${i}/${j}')"><span class="photo cover c${j}" ${pic(i)}></span><span class="name">${name}<small>${trackSummary(i,j)}</small></span>${icon(13)}</button>`)).join("")}</section>`;
}

// Medal collections have a dedicated layout. Artist and song pages share a two-column shell.
function draw(kind, i, j) {
  const song = kind === "song",
    name = song ? tracks[i][j] : names[i];
  document.title = name + " • CampusCharts";
  const backBtn = `<button class="return" onclick="back()">${icon(8)} Back</button>`;
  if (kind === "medals") {
    $("main").innerHTML =
      `<article class="collection">${backBtn}<div class="flex"><div class="photo portrait" ${pic(i)}></div><h1>${name}</h1></div>${awardList(i, true)}</article>`;
    return;
  }
  const identity = `<div class="photo hero profilepic c${song ? j : 0}" ${!song&&i===0&&user.artist.cover?imageStyle(user.artist.cover):pic(i)}><div class="caption"><span>${song ? "SONG" : "ARTIST"} &nbsp; / &nbsp; ${genre[i].toUpperCase()}</span><h1>${name}</h1><div>${song?trackSummary(i,j):school(i)+" · "+rankText(place(i,null,0,0))+" nationwide this week"}</div></div></div>`;
  $("main").innerHTML =
    `<article class="detail">${backBtn}<div class="profileGrid"><div>${identity}${song ? `<div class="fanbuttons song-actions" role="group" aria-label="React to this song">${reactionButtons(i, j)}</div>${collectButton(i,j)}` : ""}
 ${song ? `<button class="row" onclick="navigate('#artist/${i}')"><span class="photo" ${pic(i)}></span><span class="name">${names[i]}<small>Artist profile · ${school(i)}</small></span>${icon(13)}</button>` : `<div id="fan">${fanButtons(i)}</div>`}
 </div>
 <div class="features"><section id="rankPanel">${rankingPanel(i,song?j:null)}</section>${song?creditButton(i,j):""}${song || (i === 0 && !user.public) ? "" : awardList(i)}${chartSongs(i, song ? j : -1)}${i===0&&!song?publishedReleases():""}${platforms(i, song ? j : null)}</div></div></article>`;
}
