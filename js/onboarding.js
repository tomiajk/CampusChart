function joinShell(exit = "") {
  return `<div class="joinBar"><div class="logo flex"><i></i>CampusCharts</div>${exit}</div>
 <div class="joinGrid"><div class="sleeve" aria-hidden="true">${[0, 1, 3, 4].map((i) => `<div class="photo" ${pic(i)}></div>`).join("")}<b>✳</b></div>`;
}
// Keep unfinished setup in memory. Leaving at any step discards the draft.
let setup;
function firstVisit() {
  try {
    return (
      !localStorage.getItem("cc.onboarded") &&
      !localStorage.getItem("cc.profiles.v1")
    );
  } catch {
    return true;
  }
}
function startSetup() {
  document.title = "Welcome • CampusCharts";
  setup = {
    step: 0,
    role,
    profiles: JSON.parse(JSON.stringify(user)),
    follows: new Set(following),
  };
  if (signedOut) {
    setup.role = "fan";
    setup.profiles = structuredClone(defaults);
    setup.follows.clear();
  }
  if (signedOut || firstVisit()) {
    for (const key of ["fan", "artist"])
      Object.assign(setup.profiles[key], { name: "", campus: "", bio: "" });
  }
  showStep();
}

// Commit only the chosen identity. The other role and its saved links stay intact.
function finishSetup(guest = false) {
  let destination = "";
  if (!guest) {
    // Cancel leaves the saved demo intact. Only a completed signup replaces it.
    if (signedOut) {
      user = structuredClone(defaults);
      following = [];
      for (const key of Object.keys(reactions)) delete reactions[key];
      saveLibrary();
      document.body.classList.remove("reduced");
      if (pendingPhone) user.verifiedPhone = pendingPhone;
      pendingPhone = "";
      if(pendingGoogle)user.google=pendingGoogle;pendingGoogle="";
      user.artistSetup=setup.role==="artist";
      rememberIdentity(pendingIdentity);
      setSignedOut(false);
    }
    role = setup.role;
    user[role] = setup.profiles[role];
    saveUser();
    if (role === "fan") {
      for(const id of setup.follows)if(!following.includes(id)) logFanAction("follow",id);
      following = [...setup.follows];
      saveLibrary();
    } else destination = "#me";
  }
  try {
    localStorage.setItem("cc.onboarded", "1");
  } catch {}
  setup = null;
  history.replaceState(
    {
      page: 0,
      chartType: 0,
      period: 0,
      query: "",
      campus: !guest && role === "fan" ? user.fan.campus : "",
    },
    "",
    location.href.split("#")[0] + destination,
  );
  route();
}

function roleOptions() {
  return [
    ["fan", "I’m a fan", "Discover artists and follow their rise.", 2],
    ["artist", "I’m an artist", "Share your music and track your rank.", 0],
  ]
    .map(
      ([key, label, hint, i]) =>
        `<label class="identityChoice"><span>${icon(i)}</span><strong>${label}<small>${hint}</small></strong><input type="radio" name="role" value="${key}" ${setup.role === key ? "checked" : ""}></label>`,
    )
    .join("");
}

function profileFields(profile, artist) {
  const field = (key, label, limit) =>
    `<label>${label}<input required pattern=".*\\S.*" maxlength="${limit}" name="${key}" value="${safe(profile[key])}" placeholder="${key === "genre" ? "Afrobeats" : artist ? "Your stage name" : "Your name"}"></label>`;
  return (
    field("name", artist ? "Stage name" : "Display name", 28) +
    campusPicker(profile.campus) +
    (artist ? field("genre", "Genre", 24) : "")
  );
}

function suggestions(profile) {
  return names
    .map((_, i) => i)
    .filter((i) => school(i) === profile.campus)
    .map(
      (i) =>
        `<label class="identityChoice"><span class="photo" ${pic(i)}></span><strong>${names[i]}<small>${genre[i]}</small></strong><input aria-label="Follow ${names[i]}" type="checkbox" value="${i}" ${setup.follows.has(i) ? "checked" : ""}></label>`,
    )
    .join("");
}

function showStep() {
  const { step } = setup,
    artist = setup.role === "artist",
    profile = setup.profiles[setup.role];
  const [heading, hint, content, action] = [
    [
      "Find your sound.",
      "How do you want to use CampusCharts?",
      roleOptions(),
      "Continue",
    ],
    [
      "Your campus profile",
      artist
        ? "This is how fans will see you on the charts."
        : "We’ll start you on your campus chart.",
      profileFields(profile, artist),
      "Continue",
    ],
    artist
      ? [
          "Introduce yourself.",
          "Add a short bio for fans visiting your profile.",
          `<label class="identityChoice"><span class="photo" ${pic(0)}></span><strong>${safe(profile.name)}<small>${safe(profile.genre)} · ${profile.campus}</small></strong></label><label>Bio (optional)<textarea name="bio" rows="4" maxlength="190" placeholder="Where did your music start?">${safe(profile.bio)}</textarea></label>`,
          "Open my dashboard",
        ]
      : [
          "Follow your favourites.",
          `Meet artists from ${profile.campus}. Choose as many as you like, or continue without following anyone.`,
          suggestions(profile),
          "See my campus chart",
        ],
  ][step];
  $("main").innerHTML =
    `${joinShell(signedOut ? '<button onclick="logout()">Cancel</button>' : '<button onclick="finishSetup(true)">Browse charts</button>')} <form id="join"><div class="joinProgress">${step ? '<button type="button" onclick="setup.step--;showStep()">← Back</button>' : ""}<span>Step ${step + 1} of 3</span><progress max="3" value="${step + 1}"></progress></div>
 <h1 tabindex="-1">${heading}</h1><p>${hint}</p>${content}
 <button class="dark">${action} <span aria-hidden="true">→</span></button></form></div>`;
  const form = $("#join");
  // Update the draft as the user types so Back preserves partial fields.
  form.oninput = ({ target }) => {
    if (target.name === "role") setup.role = target.value;
    else if (target.type === "checkbox")
      setup.follows[target.checked ? "add" : "delete"](+target.value);
    else if (target.name) profile[target.name] = target.value;
  };
  form.onsubmit = (e) => {
    e.preventDefault();
    if (step === 1 && !form.elements.campus.value) return openCampuses();
    if (step)
      for (const [key, value] of new FormData(form))
        profile[key] = value.trim();
    if (step === 2) return finishSetup();
    setup.step++;
    showStep();
  };
  $("#join h1").focus({ preventScroll: true });
  scrollTo(0, 0);
}

// Prototype only. Signing out hides the local profile but keeps it available for sign-in.
let signedOut = false;
try {
  signedOut = localStorage.getItem("cc.signedOut") === "1";
} catch {}

function setSignedOut(value) {
  signedOut = value;
  try {
    localStorage.setItem("cc.signedOut", value ? "1" : "0");
  } catch {}
}

function logout() {
  pendingIdentity = pendingPhone = pendingGoogle = "";
  setup = null;
  setSignedOut(true);
  history.replaceState({}, "", "#auth");
  route();
}
