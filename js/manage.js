// Single-browser prototype. The extra devices and all identity checks are simulated.
let pendingGoogle = "",
  imageDraft = {};
const accountEmail = () => identity.replace(/^Google · /, "");
function settings() {
  return (
    topbar("Settings") +
    `<div class="manage">
 <section><h2>Account</h2>
 ${menu("Edit profile", "Photo, name, campus and bio", "#me/edit", 15)}
 ${menu("Sign-in & recovery", "Email, phone and Google", "#me/security", 16)}
 ${menu("Active sessions", "Manage signed-in devices", "#me/sessions", 7)}
 ${role === "fan" ? menu(user.artistSetup ? "Open artist profile" : "Become an artist", "Keep your fan library and achievements", "#me/become", 0) : ""}</section>
 <section><h2>Preferences</h2>
 ${menu("Privacy", "Public profile and search history", "#me/privacy", 16)}
 ${menu("Notification preferences", "Choose your in-app alerts", "#me/alerts", 14)}
 <label class="pref">Reduce motion<input type="checkbox" ${user.reduced ? "checked" : ""} onchange="user.reduced=this.checked;document.body.classList.toggle('reduced',user.reduced);saveUser()"></label></section>
 <section><h2>Demo account</h2>${menu("Replay onboarding", "Choose a role and set up your profile", "#welcome", 15)}
 <button class="danger" onclick="navigate('#me/delete')">Delete account</button></section></div>`
  );
}
function privacySettings() {
  const options = [
    ["public", "Show artist medals"],
    ["hideBio", "Hide artist bio"],
    ["hideLinks", "Hide public streaming profile links"],
    ["noHistory", "Pause recent searches"],
  ];
  return (
    topbar("Privacy") +
    `<div class="manage"><h2>Visibility</h2><p>Your fan library and contact details stay private. Artist settings affect your public profile across both previews.</p>
 ${options.map(([key, label]) => `<label class="pref">${label}<input type="checkbox" ${user[key] ? "checked" : ""} onchange="user['${key}']=this.checked;saveUser()"></label>`).join("")}
 <button class="outline" onclick="user.searches=[];saveUser();this.textContent='Recent searches cleared';this.disabled=true">Clear recent searches</button>
 <p>Pausing hides saved searches until you resume. Clear removes them from this profile.</p></div>`
  );
}
function accessSettings() {
  return (
    topbar("Sign-in & recovery") +
    `<div class="manage"><p class="demoNote">Demo only · Use sample details. No codes are sent and no real accounts are connected.</p>
 <section><h2>Email</h2><p>${safe(accountEmail())} · Verified</p>
 <button class="outline" onclick="editContact(false)">Change email</button></section>
 <section><h2>Recovery phone</h2><p>${user.verifiedPhone ? safe(user.verifiedPhone) + " · Verified" : "Optional. Use a verified phone to recover access if you lose your email."}</p>
 <div class="flex"><button class="outline" onclick="editContact(true)">${user.verifiedPhone ? "Change" : "Add"} phone</button>${user.verifiedPhone ? '<button class="danger" onclick="removeContact()">Remove phone</button>' : ""}</div></section>
 <section><h2>Google</h2><p>${user.google ? safe(user.google) + " · Connected" : "Use a sample Google account as another way to sign in."}</p>
 <button class="outline" onclick="manageGoogle()">${user.google ? "Disconnect" : "Connect"} Google</button></section>
 <section><h2>Account recovery</h2><p>Choose Recover account on the sign-in page and verify your saved email or recovery phone.</p></section></div>`
  );
}
function confirmAction(title, body, label, action) {
  show(
    `<h2>${title}</h2><p>${body}</p><button class="dark" id="confirmAction">${label}</button><button class="reset" onclick="modal.close()">Cancel</button>`,
  );
  $("#confirmAction").onclick = action;
}
function manageGoogle() {
  const linked = !!user.google;
  confirmAction(
    linked ? "Disconnect Google?" : "Connect Google",
    linked
      ? "Sign in with your verified email instead."
      : "Demo Google account · Ada (ada@example.com). Your primary email stays the same.",
    linked ? "Confirm disconnect" : "Use demo Google account",
    () => {
      if (linked) delete user.google;
      else user.google = "ada@example.com";
      saveUser();
      route();
    },
  );
}
function removeContact() {
  confirmAction(
    "Remove recovery phone?",
    "You’ll need access to your verified email to recover this profile.",
    "Confirm removal",
    () => {
      delete user.verifiedPhone;
      saveUser();
      route();
    },
  );
}

// Keep changes in closures until verification succeeds. Closing a dialog drops
// the pending action. A new code replaces the previous form and handler.
function confirmCode(contact, next) {
  const code = String(100000 + Math.floor(Math.random() * 900000));
  show(`<form class="manageForm"><h2>Verify your details</h2><p>Enter the code for ${safe(contact)}.</p>
 <div class="demoCode">Demo code <b>${code}</b></div>
 <label>Verification code<input name="code" inputmode="numeric" maxlength="6" required pattern="[0-9]{6}"></label>
 <p role="alert"></p><button class="dark">Verify and continue</button><button type="button" class="reset">New code</button></form>`);
  const form = $(".manageForm");
  form.querySelector(".reset").onclick = () => confirmCode(contact, next);
  form.onsubmit = (e) => {
    e.preventDefault();
    if (form.elements.code.value !== code) {
      form.querySelector("[role=alert]").textContent =
        "Incorrect code. Try again.";
      return;
    }
    next();
  };
}
function editContact(phone, recover = false) {
  show(`<form class="manageForm"><h2>${phone ? "Recovery phone" : "Change email"}</h2>
 <p>The current details stay in place until you verify the replacement.</p>
 <label>${phone ? "Phone number" : "New email"}<input name="contact" required maxlength="254" type="${phone ? "tel" : "email"}" placeholder="${phone ? "+234 801 234 5678" : "you@example.com"}"></label>
 <p role="alert"></p><button class="dark">Get verification code</button></form>`);
  const form = $(".manageForm");
  form.onsubmit = (e) => {
    e.preventDefault();
    const raw = form.elements.contact.value.trim(),
      value = phone ? normalizePhone(raw) : raw.toLowerCase();
    if (phone ? !validPhone(value) : !validEmail(value)) {
      form.querySelector("[role=alert]").textContent =
        "Check the format and try again.";
      return;
    }
    confirmCode(value, () => {
      if (phone) user.verifiedPhone = value;
      else rememberIdentity(value);
      saveUser();
      if (recover) restoreAccess();
      else route();
    });
  };
}
function restoreAccess() {
  pendingGoogle = "";
  modal.close();
  verified(false, accountEmail());
}
function recoverAccess() {
  show(`<form class="manageForm"><h2>Recover account</h2><p>Use your verified email or recovery phone. This demo checks only this browser.</p>
 <label>Email or phone<input required name="contact" maxlength="254"></label><p role="alert"></p>
 <button class="dark">Get recovery code</button></form>`);
  const form = $(".manageForm");
  form.onsubmit = (e) => {
    e.preventDefault();
    const value = form.elements.contact.value.trim().toLowerCase();
    if (hasProfile && value && value === accountEmail())
      return confirmCode(value, restoreAccess);
    if (
      hasProfile &&
      user.verifiedPhone &&
      normalizePhone(value) === user.verifiedPhone
    )
      return confirmCode(user.verifiedPhone, () => editContact(false, true));
    form.querySelector("[role=alert]").textContent =
      "No matching recovery details in this browser.";
  };
}
function sessionSettings() {
  const devices = (user.devices ??= ["Chrome · Windows", "Safari · iPhone"]);
  return (
    topbar("Active sessions") +
    `<div class="manage"><p class="demoNote">Sample devices · Signing out another device only changes this preview.</p>
 <section><h2>This browser</h2><p>Current session</p><button class="outline" onclick="logout()">Log out</button></section>
 <section><h2>Other devices</h2>${devices.map((name, i) => `<div class="pref">${name}<button class="reset" onclick="endSessions(${i})">Sign out</button></div>`).join("") || "<p>No other sessions.</p>"}
 ${devices.length ? '<button class="outline" onclick="endSessions()">Sign out other devices</button>' : ""}</section></div>`
  );
}
function endSessions(i) {
  confirmAction(
    "End demo sessions?",
    i === undefined
      ? "Only this browser will remain signed in."
      : user.devices[i],
    "Confirm sign out",
    () => {
      if (i === undefined) user.devices = [];
      else user.devices.splice(i, 1);
      saveUser();
      route();
    },
  );
}
function artistSetup() {
  if (user.artistSetup)
    return (
      topbar("Artist profile") +
      '<button class="dark" onclick="enterArtist()">Open artist dashboard</button>'
    );
  return (
    topbar("Become an artist") +
    `<form class="manageForm" onsubmit="event.preventDefault();createArtist(this)"><h2>Set up your artist profile</h2>
 <p>Keep your fan profile and library. This changes the sample artist on this device. Verify your student status in My music before submitting releases.</p>
 <label>Stage name<input name="stage" required maxlength="28" pattern=".*\\S.*"></label>
 ${campusPicker(user.fan.campus)}<label>Genre<input name="styleName" required maxlength="24" pattern=".*\\S.*"></label>
 <button class="dark">Create artist profile</button></form>`
  );
}
function createArtist(form) {
  Object.assign(user.artist, {
    name: form.elements.stage.value.trim(),
    genre: form.elements.styleName.value.trim(),
    campus: form.elements.campus.value,
    bio: "",
  });
  user.artistSetup = true;
  studio().campus = "";
  enterArtist();
}
function enterArtist() {
  role = "artist";
  saveUser();
  navigate("#me");
}
function deleteScreen() {
  return (
    topbar("Delete account") +
    `<form class="manageForm" onsubmit="event.preventDefault();deleteDemo()">
 <h2>Delete this demo account?</h2><p>This permanently removes both profiles, photos, saved music, local releases, activity, notifications and preferences from this browser. External accounts are unaffected.</p>
 <label>Type DELETE to confirm<input required pattern="DELETE" autocomplete="off"></label>
 <button class="dark destroy">Delete permanently</button><button type="button" class="reset" onclick="back()">Cancel</button></form>`
  );
}
function deleteDemo() {
  // Never clear unrelated origin data. Reload to discard in-memory drafts and sessions.
  try {
    for (const key of [
      "cc.profiles.v1",
      "cc.view",
      "cc.identity",
      "cc.onboarded",
      "cc.library",
      "cc.signedOut",
    ])
      localStorage.removeItem(key);
  } catch {
    return show(
      "<h2>Storage unavailable</h2><p>Deletion could not be confirmed. Check your browser storage settings.</p>",
    );
  }
  history.replaceState({}, "", "#auth");
  location.reload();
}
window.addEventListener?.("storage", (e) => {
  if (e.key === "cc.identity" && !e.newValue && identity) location.reload();
});

// Only generated JPEG data is used for custom CSS backgrounds. Drafts are
// committed together with the profile form, so Back cancels photo changes too.
function imageStyle(url) {
  if (!/^data:image\/jpeg;base64,[a-zA-Z0-9+/=]+$/.test(url)) return "";
  return `style="background-image:url('${url}');background-size:cover;background-position:center"`;
}
function profileImage() {
  return `<span class="photo userPhoto" ${imageStyle(user[role].photo)}></span>`;
}
function coverImage() {
  return `<div class="userCover" ${imageStyle(user.artist.cover)}></div>`;
}
function photoFields() {
  imageDraft = { photo: user[role].photo, cover: user[role].cover };
  return `<div id="imageFields">${photoControls()}</div>`;
}
function photoControls() {
  return (
    (role === "artist" ? ["photo", "cover"] : ["photo"])
      .map((key) => {
        const label = key === "photo" ? "Profile photo" : "Cover image";
        return `<div class="photoEditor"><div class="photoPreview ${key}" ${imageDraft[key] ? imageStyle(imageDraft[key]) : ""}>${imageDraft[key] ? "" : icon(15)}</div>
 <div><strong>${label}</strong><input type="file" aria-label="${label}" accept="image/jpeg,image/png,image/webp" onchange="cropImage(this,'${key}')">
 ${imageDraft[key] ? `<button class="reset" type="button" onclick="imageDraft.${key}=null;refreshPhotos()">Remove ${label.toLowerCase()}</button>` : ""}</div></div>`;
      })
      .join("") +
    "<small>JPEG, PNG or WebP up to 10 MB. Save changes to keep your edits.</small>"
  );
}
function refreshPhotos() {
  $("#imageFields").innerHTML = photoControls();
}
async function cropImage(input, key) {
  const file = input.files[0];
  input.value = "";
  if (!file) return;
  if (
    !["image/jpeg", "image/png", "image/webp"].includes(file.type) ||
    file.size > 10 * 1024 * 1024
  )
    return show(
      "<h2>Choose another image</h2><p>Use JPEG, PNG or WebP up to 10 MB.</p>",
    );
  let bitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    return show("<h2>Couldn’t open image</h2><p>Try another file.</p>");
  }
  if (!input.isConnected) {
    bitmap.close();
    return;
  }
  const cover = key === "cover";
  show(`<form class="manageForm crop"><h2>Crop ${cover ? "cover" : "photo"}</h2>
 <canvas width="${cover ? 960 : 420}" height="${cover ? 360 : 420}" class="${cover ? "" : "circleCrop"}"></canvas>
 ${["Zoom", "Horizontal", "Vertical"].map((label, i) => `<label>${label}<input type="range" min="${i ? 0 : 100}" max="${i ? 100 : 300}" value="${i ? 50 : 100}"></label>`).join("")}
 <button class="dark">Use image</button></form>`);
  const form = $(".crop"),
    canvas = form.querySelector("canvas"),
    ctx = canvas.getContext("2d");
  function drawCrop() {
    const [zoom, x, y] = Array.from(
      form.querySelectorAll("input"),
      (el) => Number(el.value) / 100,
    );
    const scale =
      Math.max(canvas.width / bitmap.width, canvas.height / bitmap.height) *
      zoom;
    const w = bitmap.width * scale,
      h = bitmap.height * scale;
    ctx.fillStyle = "#faf9f6";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(
      bitmap,
      (canvas.width - w) * x,
      (canvas.height - h) * y,
      w,
      h,
    );
  }
  form.oninput = drawCrop;
  drawCrop();
  modal.addEventListener("close", () => bitmap.close(), { once: true });
  form.onsubmit = (e) => {
    e.preventDefault();
    imageDraft[key] = canvas.toDataURL("image/jpeg", 0.86);
    refreshPhotos();
    modal.close();
  };
}
