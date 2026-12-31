// In-app prototype only. Each role has its own preferences, messages and read state.
// Store raw text and structured destinations. Escape strings when displaying them.
const noticeTypes = {
  charts: ["Weekly charts", "New nationwide chart editions"],
  campus: ["Campus charts", "New rankings at your university"],
  medals: ["Achievements", "Medals and personal milestones"],
  releases: ["New music", "Releases by artists you follow"],
  leaders: [
    "Artist milestones",
    "When an artist you follow reaches number one",
  ],
  rank: ["Ranking changes", "Chart entries and changes in your position"],
  review: ["Submissions", "Release decisions and song ownership reviews"],
  student: ["Student verification", "Changes to your campus verification"],
};
function categories(view) {
  return [
    "charts",
    "campus",
    "medals",
    ...(view === "artist"
      ? ["rank", "review", "student"]
      : ["releases", "leaders"]),
  ];
}
function exampleNotice(type, view) {
  const campusName = user[view].campus;
  const artist = following[0];
  switch (type) {
    case "charts":
      return [
        "The weekly chart is out",
        editionLabel(0, 0) + " · See the nationwide top artists.",
        { chart: "" },
      ];
    case "campus":
      return [
        campusName + " chart update",
        "See which songs are leading on your campus.",
        { chart: campusName, songs: true },
      ];
    case "medals":
      return [
        "New medal unlocked",
        view === "artist"
          ? "Monthly champion · View your collection."
          : "First step · Welcome to CampusCharts.",
        "#me/medals",
      ];
    case "rank": {
      const { current, previous } = historyStats(0, null, 0, 0);
      return [
        "You’re #" + current + " nationwide",
        "Last week you were #" + previous + ". See your chart history.",
        "#artist/0",
      ];
    }
    case "review":
      return [
        "Release published",
        studio().songs[0].title + " is on your artist profile.",
        "#me/release/0",
      ];
    case "student":
      return [
        isStudent() ? "Student verification approved" : "Verification required",
        campusName + " · Check your artist account.",
        "#me",
      ];
    case "releases":
      if (artist !== undefined)
        return [
          "New music from " + (artist === 0 ? user.artist.name : names[artist]),
          tracks[artist][0] + " · Open song details.",
          "#song/" + artist + "/0",
        ];
      break;
    case "leaders": {
      const leader = following.find(
        (i) => place(i, null, 0, 0, school(i)) === 1,
      );
      if (leader !== undefined)
        return [
          (leader === 0 ? user.artist.name : names[leader]) +
            " is #1 at " +
            school(leader),
          "See this week’s campus chart.",
          { chart: school(leader) },
        ];
    }
  }
}

// Seed once. Viewing an inbox, refreshing a chart or revisiting a song must
// never produce a new notification.
function inbox(view = role) {
  user.inboxes ??= {};
  if (!user.inboxes[view]) {
    const now = Date.now();
    const examples =
      view === "artist"
        ? ["rank", "charts", "medals", "student"]
        : ["releases", "charts", "campus", "leaders", "medals"];
    const items = examples.flatMap((type, i) => {
      const sample = exampleNotice(type, view);
      if (!sample) return [];
      const [title, body, destination] = sample;
      return [
        {
          type,
          title,
          body,
          destination,
          time: now - [5, 42, 140, 1520, 1900][i] * 60000,
          read: i >= 3,
        },
      ];
    });
    user.inboxes[view] = { items, muted: {} };
    saveUser();
  }
  return user.inboxes[view];
}
function renderBell() {
  const bell = $("#bell"),
    active = identity && !signedOut;
  const count = active ? inbox().items.filter((item) => !item.read).length : 0;
  bell.ariaLabel = count
    ? "Notifications, " + count + " unread"
    : "Notifications";
  bell.innerHTML =
    uiIcon(
      "M5 10a7 7 0 0 1 14 0c0 4 2 5 2 7H3c0-2 2-3 2-7M10 20a2.5 2.5 0 0 0 4 0",
    ) + (count ? `<span>${count > 99 ? "99+" : count}</span>` : "");
}
function deliver(view, type, title, body, destination) {
  const box = inbox(view);
  if (box.muted[type]) return;
  box.items.unshift({
    type,
    title,
    body,
    destination,
    time: Date.now(),
    read: false,
  });
}
// Workflow actions save their own data and notifications together.
function releaseNotice(id, state) {
  if (!["Published", "Changes requested", "In review"].includes(state)) return;
  const s = studio().songs[id];
  const heading = {
    "In review": "Submission received",
    Published: "Release published",
    "Changes requested": "Changes requested",
  }[state];
  deliver(
    "artist",
    "review",
    heading,
    s.title +
      " · " +
      (state === "Changes requested"
        ? "Check the reviewer’s notes."
        : "View release details."),
    "#me/release/" + id,
  );
  if (state === "Published" && !s.published && following.includes(0))
    deliver(
      "fan",
      "releases",
      "New music from " + user.artist.name,
      s.title + " · View artist profile.",
      "#artist/0",
    );
}
function toggleVerification() {
  const approved = !isStudent();
  studio().campus = approved ? user.artist.campus : "";
  deliver(
    "artist",
    "student",
    approved ? "Student verification approved" : "Campus verification required",
    user.artist.campus + " · View student status.",
    "#me",
  );
  saveUser();
  route();
}
function approveVersion(id, index) {
  const song = studio().songs[id],
    version = song.versions[index];
  if (!version.pending) return;
  version.pending = false;
  deliver(
    "artist",
    "review",
    "Song link approved",
    song.title + " · " + services[version.p],
    "#me/release/" + id,
  );
  saveUser();
  route();
}
function updateRead(index) {
  const items = inbox().items;
  if (index === undefined) items.forEach((item) => (item.read = true));
  else items[index].read = !items[index].read;
  saveUser();
  route();
}
function openNotice(index) {
  const item = inbox().items[index];
  item.read = true;
  saveUser();
  const destination = item.destination;
  if (typeof destination === "string") return navigate(destination);
  openEdition(Number(!!destination.songs), 0, 0, destination.chart);
}
// Dedicated glyphs avoid inheriting layout rules from the chart and medal grids.
const noticePaths = {
  heart: "M12 21L3 12C-2 4 8 1 12 7C16 1 26 4 21 12Z",
  person: "M16 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0M4 21v-1a8 6 0 0 1 16 0v1",
  rank: "M3 18l6-7 4 4 8-10M14 5h7v7",
  charts: "M4 20V12h4v8H4ZM10 20V4h4v16h-4ZM16 20V8h4v12h-4Z",
  medals:
    "M8 3h8v5a4 4 0 0 1-8 0ZM8 5H4v2a5 5 0 0 0 5 5M16 5h4v2a5 5 0 0 1-5 5M12 12v5M9 17h6l1 4H8Z",
  student: "M12 2l8 3v6q0 7-8 11-8-4-8-11V5ZM8.5 11.5l2.4 2.4 4.8-5",
  campus: "M2 9l10-6 10 6H2ZM5 12v6M10 12v6M14 12v6M19 12v6M3 21h18",
  releases:
    "M9 17V6l11-3v12M9 10l11-3M9 17a3.3 2.6 0 1 1-6.6 0 3.3 2.6 0 1 1 6.6 0M20 15a3.3 2.6 0 1 1-6.6 0 3.3 2.6 0 1 1 6.6 0",
  leaders: "M3 6l5 5 4-8 4 8 5-5-2 11H5ZM6 21h12",
  review: "M14 3H5v18h14V8l-5-5ZM14 3v5h5M8 14l3 3 5-6",
};
function noticeGlyph(type) {
  return `<span class="noticeIcon" data-topic="${type}">${uiIcon(noticePaths[type])}</span>`;
}
function notificationCentre(unread) {
  document.title = "Notifications • CampusCharts";
  const items = inbox().items,
    count = items.filter((item) => !item.read).length;
  const today = new Date().toDateString();
  const groups = { Today: [], Earlier: [] };
  items.forEach((item, index) => {
    if (unread && item.read) return;
    const date = new Date(item.time),
      group = date.toDateString() === today ? "Today" : "Earlier";
    const time = date.toLocaleString("en-GB", {
      ...(group === "Today" ? {} : { month: "short", day: "numeric" }),
      hour: "2-digit",
      minute: "2-digit",
    });
    const action = item.read ? "Mark as unread" : "Mark as read";
    const envelope = item.read
      ? "M3 7l9-5 9 5v13H3ZM3 7l9 6 9-6M3 20l6-8M21 20l-6-8"
      : "M3 5h18v14H3ZM3 6l9 7 9-7";
    groups[group].push(`<div class="notice ${item.read ? "" : "fresh"}">
 <button class="noticeOpen" onclick="openNotice(${index})">
 ${noticeGlyph(item.type)}
 <span class="noticeCopy"><strong>${safe(item.title)}</strong><span>${safe(item.body)}</span>
 <small>${noticeTypes[item.type][0]}<time datetime="${date.toISOString()}">${time}</time></small></span></button>
 <button class="readDot" title="${action}" aria-label="${action}" onclick="updateRead(${index})">${uiIcon(envelope)}</button></div>`);
  });
  const rows = Object.entries(groups)
    .map(([label, entries]) =>
      entries.length
        ? `<section><h3>${label}</h3><div class="noticeList">${entries.join("")}</div></section>`
        : "",
    )
    .join("");
  return `<div class="inbox">
 <div class="inboxHead flex"><button onclick="back()" aria-label="Back">${icon(8)}</button>
 <div><h1>Notifications</h1><p>${role === "artist" ? "Artist" : "Fan"} · Sample notifications</p></div>
 <button aria-label="Notification preferences" title="Notification preferences" onclick="navigate('#me/alerts')">${uiIcon("M3 7h5m4 0h9M3 17h9m4 0h5M12 7a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0M17 17a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0")}</button></div>
 <div class="inboxTabs flex"><button aria-pressed="${!unread}" onclick="filterInbox(false)">All</button><button aria-label="Unread · ${count}" aria-pressed="${unread}" onclick="filterInbox(true)">Unread <b>${count}</b></button>
 <button class="markAll" onclick="updateRead()" ${count ? "" : "disabled"}>${uiIcon("M2 12l5 5L18 6M11 15l2 2 9-10")}Mark all as read</button></div>
 ${rows || `<div class="caughtUp">${uiIcon("M3 5h18v14H3ZM3 6l9 7 9-7")}<h2>You’re all caught up</h2><p>No unread notifications.</p><button class="outline" onclick="filterInbox(false)">View all</button></div>`}</div>`;
}
function filterInbox(unread) {
  history.replaceState(
    { ...history.state, y: 0 },
    "",
    unread ? "#me/notifications/unread" : "#me/notifications",
  );
  route();
}
function notificationPreferences() {
  const box = inbox();
  return (
    topbar("Notifications") +
    `<div class="alertPrefs"><h2>In-app alerts</h2>
 <p>Choose future notifications for your ${role} profile. Existing messages stay in your inbox.</p>
 ${categories(role)
   .map(
     (type) =>
       `<label class="pref"><span>${noticeTypes[type][0]}<small>${noticeTypes[type][1]}</small></span><input type="checkbox" role="switch" ${box.muted[type] ? "" : "checked"} onchange="inbox().muted['${type}']=!this.checked;saveUser()"></label>`,
   )
   .join("")}
 <button class="outline" onclick="sampleAlerts()">Preview sample alerts</button>
 <p>Demo only · Saved in this browser. No push notifications or emails are sent.</p></div>`
  );
}
function sampleAlerts() {
  const types = categories(role).filter(
    (t) => !inbox().muted[t] && exampleNotice(t, role),
  );
  show(`<h2>Preview alerts</h2><p>Choose an enabled topic to add a sample to your inbox.${role === "fan" ? " Music alerts depend on who you follow." : ""}</p>
 ${types.map((t) => `<button class="row" onclick="previewAlert('${t}')">${noticeGlyph(t)}${noticeTypes[t][0]}</button>`).join("") || "<p>No matching topics enabled.</p>"}`);
}

function previewAlert(type) {
  deliver(role, type, ...exampleNotice(type, role));
  saveUser();
  navigate("#me/notifications");
}
