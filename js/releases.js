// Keep the approved snapshot separate from an edit. Returning an edit for changes
// never replaces the credits already visible on the public artist profile.
function releaseState(song, id) {
  return song.state || (id < 3 ? "Published" : "Draft");
}
function releaseData(song, id) {
  const sample = song?.versions.find((v) => v.stats);
  return (
    song?.draft ||
    song?.published || {
      title: song?.title || "",
      genre: user.artist.genre,
      date:
        id !== null && id < 3
          ? ["2026-10-09", "2026-09-18", "2026-08-21"][id]
          : sample
            ? "2026-12-04"
            : "",
      features: "",
      explicit: "Clean",
    }
  );
}
function metadata(data) {
  return `<div class="credits"><strong>${safe(data.title)}</strong><p>${names[0]}${data.features ? " feat. " + safe(data.features) : ""}</p>
 <small>${safe(data.genre)} · ${safe(data.date || "Date missing")} · ${safe(data.explicit)}</small></div>`;
}
function releaseEditor(id) {
  const song = studio().songs[id],
    data = releaseData(song, id);
  if (song?.state === "In review") return submissionCard(id);
  return `<h2>Song details</h2><p>${song?.versions.some((v) => v.stats) || (id !== null && id < 3) ? "Sample metadata. Check the title, genre and release date." : "Enter the release credits. No live catalogue lookup is available."}</p>
 <form class="releaseForm" onsubmit="event.preventDefault();saveRelease(this,${id},event.submitter.value)">
 <label>Song title<input name="title" maxlength="80" required value="${safe(data.title)}" ${id !== null && id < 3 ? "readonly" : ""} placeholder="Enter song title"></label>
 <label>Primary artist<input readonly value="${names[0]}"></label>
 <label>Featured artists (optional)<input name="features" maxlength="160" value="${safe(data.features)}" placeholder="Separate names with commas"></label>
 <label>Genre<input name="genre" list="genres" maxlength="32" value="${safe(data.genre)}"></label>
 <datalist id="genres">${[...new Set(genre)].map((g) => `<option value="${g}"></option>`).join("")}</datalist>
 <label>Release date<input type="date" name="date" value="${safe(data.date)}"></label>
 <label>Lyrics<select name="explicit"><option>Clean</option><option ${data.explicit === "Explicit" ? "selected" : ""}>Explicit</option></select></label>
 <p>${song?.versions.length || 0} linked versions · You can link more from song detail.</p>
 <button class="dark wide" value="review">Review submission</button>
 <button class="outline wide" value="draft">Save draft</button></form>`;
}
function saveRelease(form, id, action) {
  const data = Object.fromEntries(new FormData(form));
  for (const key in data) data[key] = data[key].trim();
  const songs = studio().songs;
  const duplicate = songs.some(
    (s, i) =>
      i !== id &&
      [s.title, s.published?.title].some(
        (t) => t?.toLowerCase() === data.title.toLowerCase(),
      ),
  );
  const error = (name, text) => {
    const input = form.elements[name];
    input.setCustomValidity(text);
    input.reportValidity();
    input.oninput = () => input.setCustomValidity("");
  };
  if (!data.title || duplicate)
    return error(
      "title",
      "Use a unique title or link a version to the existing song.",
    );
  if (action === "review") {
    if (!data.genre) return error("genre", "Add a genre before submitting.");
    if (!data.date) return error("date", "Choose the release date.");
  }
  if (id === null) {
    id = songs.push({ versions: [] }) - 1;
    // Reload or Back must resume this same draft instead of creating a second record.
    history.replaceState(history.state, "", "#me/submit/" + id);
  }
  const song = songs[id];
  Object.assign(song, { title: data.title, draft: data, state: "Draft" });
  saveUser();
  if (action === "draft") return navigate("#me/release/" + id);
  show(`<div class="studio"><h2>Review submission</h2>${metadata(data)}
 <p>${song.versions.length ? song.versions.map((v) => services[v.p] + (v.pending ? " (ownership pending)" : "")).join(" · ") : "No platform links"}</p>
 <p>Only approved links appear publicly. Publishing does not guarantee a chart position.</p>
 <button class="dark" onclick="setReleaseState(${id},'In review',true)">Submit release</button>
 <button class="reset" onclick="modal.close()">Edit details</button></div>`);
}
function setReleaseState(id, state, openSong = false) {
  const song = studio().songs[id];
  if (state === "Archived") song.hidden = true;
  if (state === "Published") {
    delete song.hidden;
    if (!isStudent()) return studentDemo();
    song.published = { ...song.draft };
    delete song.draft;
  }
  if (state !== song.state) releaseNotice(id,state);
  song.state = state;
  song.updated = new Date().toLocaleString("en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
  });
  saveUser();
  if (openSong) navigate("#me/release/" + id);
  else route();
}
function submissionCard(id) {
  const song = studio().songs[id],
    state = releaseState(song, id);
  const reviewing = state === "In review";
  const note = {
    Draft: "Only you can see these draft changes.",
    "In review": "Awaiting a decision. Withdraw to edit the submission.",
    "Changes requested":
      "Review note · Check the artist credits and release date, then resubmit.",
    Published:
      "Visible on your artist profile. Chart eligibility is assessed separately.",
    Archived: "Removed from the public release list. Your links are saved.",
  }[state];
  return `<div class="platformCard"><div class="flex between"><strong>Release status</strong><b class="status ${state === "Published" ? "ok" : ""}">${state}</b></div>
 ${metadata(releaseData(song, id))}<p>${note}</p>${song.updated ? `<small>Updated ${safe(song.updated)}</small>` : ""}
 <div class="actions">${
   reviewing
     ? `<button class="dark" onclick="reviewRelease(${id})">Simulate review</button>
 <button class="outline" onclick="setReleaseState(${id},'Draft')">Withdraw</button>`
     : `<button class="dark" onclick="navigate('#me/submit/${id}')">${state === "Draft" ? "Complete submission" : state === "Published" ? "Edit release" : state === "Archived" ? "Restore as draft" : "Edit and resubmit"}</button>
 ${id >= 3 && state !== "Archived" ? `<button class="reset" onclick="archiveRelease(${id})">Archive</button>` : ""}`
 }</div></div>`;
}
function reviewRelease(id) {
  show(`<h2>Demo review</h2><p>Preview a release decision. Platform ownership checks are separate.</p>
 <button class="dark" onclick="setReleaseState(${id},'Published')">Approve and publish</button>
 <button class="reset" onclick="setReleaseState(${id},'Changes requested')">Request changes</button>`);
}
function archiveRelease(id) {
  show(
    `<h2>Archive this release?</h2><p>Hide it from your artist profile and keep the details and links in My music.</p><button class="dark" onclick="setReleaseState(${id},'Archived')">Confirm archive</button>`,
  );
}

// Public catalogue excludes drafts, unresolved links and artist-only review controls.
function publishedReleases() {
  const cards = studio()
    .songs.map((song, id) => {
      if (!song.published || song.state === "Archived" || song.hidden)
        return "";
      return `<div class="platformCard">${metadata(song.published)}${collectButton(0,id)}<div class="actions" data-track="0-${id}">
 ${song.versions
   .filter((v) => v.url && !v.pending)
   .map(
     (v) =>
       `<a class="outline" target="_blank" rel="noopener noreferrer" href="${safe(v.url)}">${services[v.p]} ↗</a>`,
   )
   .join("")}
 <button class="reset" onclick="reportCredit(${id})">Report incorrect attribution</button></div></div>`;
    })
    .join("");
  return cards
    ? `<section class="studio"><h2>Published releases</h2>${cards}</section>`
    : "";
}
function creditButton(i, j) {
  const data = i === 0 ? studio().songs[j]?.published : null;
  return `<section class="studio">${data ? metadata(data) : ""}<button class="reset" onclick="reportCredit(${j},${i})">Report incorrect attribution</button></section>`;
}
function reportCredit(id, artist = 0) {
  const title = artist
    ? tracks[artist][id]
    : studio().songs[id].published?.title || studio().songs[id].title;
  const key = artist + "-" + id;
  if (user.creditReports?.[key])
    return show(
      "<h2>Report pending</h2><p>This demo report is saved on this device for review.</p>",
    );
  show(`<div class="studio"><h2>Report attribution</h2><p>${safe(title)} · ${names[artist]}</p>
 <form id="reportCredits"><label>Issue<select name="issue"><option>Wrong primary artist</option><option>Missing featured artist</option><option>Wrong song link</option></select></label>
 <label>Suggested correction<input name="correction" required pattern=".*\\S.*" maxlength="200"></label>
 <small>Demo only. Saved locally without contacting anyone.</small>
 <button class="dark">Submit report</button></form></div>`);
  $("#reportCredits").onsubmit = (e) => {
    e.preventDefault();
    (user.creditReports ??= {})[key] = Object.fromEntries(
      new FormData(e.currentTarget),
    );
    saveUser();
    reportCredit(id, artist);
  };
}
