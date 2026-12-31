// A campus page always shows the current week. Its URL is independent of the
// visitor's profile and of any historical chart they were browsing beforehand.
function visitCampus(code) {
  const home = identity && !signedOut ? user[role].campus : "";
  const target = code || campus || home || schools[0];
  if (location.hash !== "#campus/" + target) navigate("#campus/" + target);
}

// Each campus gets an original colour pair and a decorative sound wave.
function campusBanner(code) {
  const index = schools.indexOf(code);
  const bars = Array.from({ length: 51 }, (_, n) => {
    const size =
      10 +
      Math.abs(Math.sin(n * 0.33 + index) * Math.cos(n * 0.115 + index)) * 165;
    return `<rect x="${n * 9}" y="${90 - size / 2}" width="5" height="${size}" rx="2.5"/>`;
  }).join("");
  return `<div class="campusBanner"><div><span>${icon(5)} CAMPUS CHARTS</span><h1>${code}</h1>
 <p>${longNames[index]}</p></div><svg aria-hidden="true" viewBox="0 0 455 180">${bars}</svg></div>`;
}
function campusRanking(code, kind) {
  const ids = snapshot(kind, 0, 0, code);
  return `<section><div class="flex between"><h2>Top ${kind ? "songs" : "artists"}</h2>
 <button class="reset" onclick="openEdition(${kind},0,0,'${code}')" aria-label="Full ${code} ${kind ? "song" : "artist"} chart">Full chart ›</button></div>
 ${ids
   .slice(0, 3)
   .map((i, k) => {
     const j = kind ? trackAt(i, 0) : null;
     const { change } = historyStats(i, j, 0, 0, code);
     return `<button class="row" onclick="navigate('#${kind ? "song/" + i + "/" + j : "artist/" + i}')">
 <b class="campusPosition">${k + 1}</b><span class="photo ${kind ? "" : "roundArt"}" ${pic(i)}></span>
 <span class="name">${kind ? tracks[i][j] : names[i]}<small>${kind ? names[i] : genre[i]}</small></span>
 <span class="campusMove ${change.startsWith("▲") ? "up" : change.startsWith("▼") ? "down" : ""}">${change}</span></button>`;
   })
   .join("")}</section>`;
}

// Only compare two actual placements. A debut has no previous rank to subtract.
function risingArtists(code) {
  const gains = snapshot(0, 0, 0, code)
    .map((i) => {
      const { current, previous } = historyStats(i, null, 0, 0);
      return { i, gain: previous ? previous - current : 0, current };
    })
    .filter((item) => item.gain > 0)
    .sort((a, b) => b.gain - a.gain);
  return `<section><h2>Rising artists</h2><p>Biggest gains on the nationwide artist chart this week</p>
 ${
   gains
     .map(
       ({
         i,
         gain,
         current,
       }) => `<button class="row" onclick="navigate('#artist/${i}')"><span class="photo roundArt" ${pic(i)}></span>
 <span class="name">${names[i]}<small>#${current} nationwide</small></span><span class="rise">↑ ${gain} ${gain === 1 ? "place" : "places"}</span></button>`,
     )
     .join("") || '<p class="campusQuiet">No artists moved up this week.</p>'
 }</section>`;
}

// Only approved snapshots enter the public feed. Older demo tracks have sample
// dates, independent of ranking. Album links never change the chart order.
function recentReleases(code) {
  const records = [];
  snapshot(0, 0, 0, code).forEach((i) => {
    if (i === 0) {
      studio().songs.forEach((song, id) => {
        if (song.hidden || song.state === "Archived") return;
        const data = song.published || (id < 3 ? releaseData(null, id) : null);
        if (data)
          records.push({
            i,
            id,
            date: data.date,
            title: safe(data.title),
            approved: !!song.published,
          });
      });
    } else {
      records.push({
        i,
        id: 1,
        title: tracks[i][1],
        date: "2026-12-" + String(16 - i).padStart(2, "0"),
      });
    }
  });
  return records.sort((a, b) => b.date.localeCompare(a.date));
}
function campusReleases(code) {
  const records = recentReleases(code);
  return `<section><h2>New releases</h2><p>Latest music from ${code}</p>
 ${records

   .map(
     ({ i, id, date, title, approved }) =>
       `<button class="row" onclick="${approved ? "campusRelease(" + id + ")" : "navigate('#song/" + i + "/" + id + "')"}"><span class="photo c${id % 3}" ${pic(i)}></span>
 <span class="name">${title}<small>${names[i]}</small></span><time datetime="${date}">${new Date(date + "T00:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" })}</time></button>`,
   )
   .join("")}</section>`;
}
function campusRelease(id) {
  const song = studio().songs[id];
  if (!song.published || song.hidden || song.state === "Archived") return show("<h2>Release unavailable</h2><p>This song is no longer published.</p>");
  const links = song.versions
    .filter((v) => v.url && !v.pending)
    .map(
      (v) =>
        `<a class="outline" href="${safe(v.url)}" target="_blank" rel="noopener noreferrer">${services[v.p]} ↗</a>`,
    )
    .join("");
  show(`<div class="studio"><h2>Release details</h2>${metadata(song.published)}${collectButton(0,id)}<div class="actions" data-track="0-${id}">${links}</div>
 <button class="dark" onclick="navigate('#artist/0')">View artist</button><button class="reset" onclick="reportCredit(${id})">Report incorrect attribution</button></div>`);
}
function campusChampions(code, p = 1) {
  const winners = Array.from({ length: editionCounts[p] - 1 }, (_, index) => {
    const n = index + 1;
    const artist = snapshot(0, p, n, code)[0],
      song = snapshot(1, p, n, code)[0];
    return `<div class="championRow"><button onclick="openEdition(0,${p},${n},'${code}')">${editionLabel(p, n)} ›</button>
 <button onclick="openEdition(0,${p},${n},'${code}')"><span class="photo roundArt" ${pic(artist)}></span>${names[artist]}</button>
 <button onclick="openEdition(1,${p},${n},'${code}')"><span class="photo" ${pic(song)}></span><span>${tracks[song][trackAt(song, n)]}<small>${names[song]}</small></span></button></div>`;
  });
  return `<div class="flex between"><h2>Past champions</h2><div class="periods">${periods.map((label, k) => `<button aria-pressed="${k === p}" onclick="document.getElementById('champions').innerHTML=campusChampions('${code}',${k})">${label}</button>`).join("")}</div></div>
 <div class="championRow champLabels"><span>Edition</span><span>#1 Artist</span><span>#1 Song</span></div>
 ${winners.slice(0, 3).join("")}${winners.length > 3 ? `<details><summary>More editions (${winners.length - 3})</summary>${winners.slice(3).join("")}</details>` : ""}`;
}
function campusPage(code) {
  document.title = code + " • CampusCharts";
  document
    .querySelectorAll("nav .active")
    .forEach((b) => b.classList.remove("active"));
  $("#campusNav").classList.add("active");
  // Detail links from this page should start on the local weekly comparison.
  campus = code;
  period = edition = page = chartType = 0;
  const ids = snapshot(0, 0, 0, code);
  const champion = ids[0],
    wins = historyStats(champion, null, 0, 0, code).wins;
  $("main").innerHTML = `<article class="campusPage" data-school="${code}">
 <div class="campusSwitch flex between"><div class="toggle">${schools.map((s) => `<button class="${s === code ? "selected" : ""}" aria-pressed="${s === code}" onclick="visitCampus('${s}')">${s}</button>`).join("")}</div><small>Sample data · ${editionLabel(0, 0)}</small></div>
 ${campusBanner(code)}
 <div class="campusGrid">${campusRanking(code, 0)}${campusRanking(code, 1)}</div>
 <button class="campusRecord" onclick="navigate('#artist/${champion}')">${noticeGlyph("medals")}<span><small>Campus spotlight</small>${names[champion]} has spent ${wins} ${wins === 1 ? "week" : "weeks"} at #1 on the ${code} artist chart in the last 12 weeks.</span>›</button>
 <div class="campusGrid">${risingArtists(code)}${campusReleases(code)}</div>
 <section id="champions">${campusChampions(code)}</section></article>`;
}
