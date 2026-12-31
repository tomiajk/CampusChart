// Snapshot the outgoing view before pushing a detail URL so Back restores filters and scroll.
function navigate(hash) {
  history.replaceState(
    {
      ...history.state,
      page,
      chartType,
      query,
      campus,
      period,
      edition,
      y: scrollY,
    },
    "",
  );
  history.pushState(
    { inside: true, page, chartType, query, campus, period, edition },
    "",
    hash,
  );
  route();
}
function detail(i) {
  navigate(
    chartType ? "#song/" + i + "/" + trackAt(i, edition) : "#artist/" + i,
  );
}
function back() {
  if (history.state?.inside) history.back();
  else go(0);
}

// Restore the base page first, then replace main for deep links. Artist zero mirrors the editable profile.
function route() {
  modal.close();
  const state = history.state;
  if (state?.page != null)
    ({ page, chartType, query, campus, period, edition = 0 } = state);
  names[0] = safe(user.artist.name);
  bios[0] = safe(user.artist.bio);
  genre[0] = safe(user.artist.genre);
  // Back and reload must not reopen the previous profile after logout.
  const privatePage = /^#me(?:\/|$)/.test(location.hash);
  if (
    location.hash === "#auth" ||
    ((privatePage || location.hash === "#welcome") && (signedOut || !identity))
  ) {
    document.body.classList.add("joining");
    return showAuth(!identity && !hasProfile);
  }
  const welcome = location.hash === "#welcome";
  document.body.classList.toggle("joining", welcome);
  if (welcome) return startSetup();
  if (location.hash === "#explore") {
    page = 1;
    period = edition = chartType = 0;
    campus = query = "";
  }
  render();
  const match = location.hash.match(
    /^#(artist|song|medals)\/([0-8])(?:\/([0-2]))?$/,
  );
  if (/^#me(?:\/|$)/.test(location.hash)) accountPage();
  else if (schools.some((code) => location.hash === "#campus/" + code))
    campusPage(location.hash.split("/")[1]);
  else if (match) {
    const [, kind, id, index] = match;
    draw(kind, +id, Number(index || 0));
  } else if (location.hash !== "#explore")
    document.title = "CampusCharts • Rankings";
  scrollTo(0, state?.y || 0);
}

// The router restores scroll after inserting content, so disable automatic restoration.
history.scrollRestoration = "manual";
window.onpopstate = route;

// Start after all feature scripts have initialized their data and restored browser preferences.
document.body.classList.toggle("reduced", !!user.reduced);
// Preserve shared deep links and the existing demo profiles on upgrade.
if (!location.hash && firstVisit()) history.replaceState({}, "", "#auth");
route();
