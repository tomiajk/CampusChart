const validEmail = (value) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(value);
const validPhone = (value) => /^\+?[1-9]\d{7,14}$/.test(value);
const normalizePhone = (raw) =>
  raw.replace(/[ ()-]/g, "").replace(/^0(?=\d{10}$)/, "+234");
// Single-profile demo. No credentials or codes leave this browser.
// Only commit a new identity after all signup steps have finished.
let identity = "",
  pendingIdentity = "",
  pendingPhone = "",
  hasProfile = false;
try {
  identity = localStorage.getItem("cc.identity") || "";
  // Older phone-only profiles need a verified email on their next visit.
  if (identity && !identity.includes("@")) signedOut = true;
  hasProfile = !!localStorage.getItem("cc.profiles.v1");
} catch {}
function rememberIdentity(value) {
  identity = value;
  pendingIdentity = "";
  hasProfile = true;
  try {
    localStorage.setItem("cc.identity", value);
  } catch {}
}

function accessScreen(title, body) {
  document.title = title + " • CampusCharts";
  $("main").innerHTML =
    joinShell('<button onclick="finishSetup(true)">Browse charts</button>') +
    `<form id="join"><h1 tabindex="-1">${title}</h1>${body}<div role="alert" id="accessError"></div></form></div>`;
  $("#join h1").focus({ preventScroll: true });
  scrollTo(0, 0);
  return $("#join");
}

function showAuth(register) {
  pendingIdentity = pendingPhone = pendingGoogle = "";
  const title = register ? "Sign up" : "Sign in";
  const form = accessScreen(
    title,
    `
 <p>${register ? "Create your CampusCharts profile." : "Welcome back to CampusCharts."}</p>
 <label>Email address<input required name="contact" type="email" autocomplete="email" placeholder="you@example.com" maxlength="254"></label>
 ${register ? '<label>Phone number (optional)<input name="phone" type="tel" autocomplete="tel" placeholder="+234 801 234 5678"></label><small>If you add a number, you’ll verify it separately.</small>' : ""}
 <button class="dark">Get email code</button>
 ${register ? "" : '<button type="button" class="reset" onclick="recoverAccess()">Recover account</button>'}
 <div class="divider">or</div>
 <button type="button" class="outline google" id="googleAccess"><b aria-hidden="true">G</b>Continue with Google</button>
 <button type="button" class="swap" onclick="showAuth(${!register})">${register ? "Already have an account? Sign in" : "New to CampusCharts? Sign up"}</button>
 <small>Prototype only. Use sample details. No messages are sent and Google sign-in is simulated.${register && hasProfile ? " Finishing sign-up replaces the saved demo profile." : ""}</small>`,
  );

  // Both email and Google use the same optional, separately checked phone.
  function begin(google) {
    const email = form.elements.contact.value.trim().toLowerCase();
    if (!google && !validEmail(email))
      return errorMessage("Enter a complete email address.");
    const raw = form.elements.phone?.value.trim() || "";
    const phone = normalizePhone(raw);
    if (raw && !validPhone(phone))
      return errorMessage(
        "Enter a Nigerian mobile number or include your country code.",
      );
    const afterEmail = (address) => {
      if (!register && google && user.google !== address)
        return errorMessage(
          "This Google account is not connected. Cancel and sign in by email.",
        );
      pendingGoogle = google ? address : "";
      if (!phone) return verified(register, address);
      verifyDemo(register, true, phone, () =>
        verified(register, address, phone),
      );
    };
    if (google) return googleDemo(register, afterEmail);
    verifyDemo(register, false, email, () => afterEmail(email));
  }
  $("#googleAccess").onclick = () => begin(true);
  form.onsubmit = (e) => {
    e.preventDefault();
    begin(false);
  };
}

function errorMessage(message) {
  $("#accessError").textContent = message;
}

function verifyDemo(register, phone, contact, onVerified) {
  const code = String(Math.floor(100000 + Math.random() * 900000));
  const form = accessScreen(
    phone ? "Verify your phone" : "Verify your email",
    `
 <p>Enter the six-digit code for <strong>${safe(contact)}</strong>.</p>
 <div class="demoCode">Demo code <b>${code}</b></div>
 <label>Verification code<input required name="code" maxlength="6" pattern="[0-9]{6}" inputmode="numeric" autocomplete="one-time-code" placeholder="000000"></label>
 <button class="dark">Verify and continue</button>
 <div class="flex between"><button type="button" id="change">Change details</button><button type="button" id="resend">New code</button></div>`,
  );
  $("#change").onclick = () => showAuth(register);
  $("#resend").onclick = () => verifyDemo(register, phone, contact, onVerified);
  form.onsubmit = (e) => {
    e.preventDefault();
    if (form.elements.code.value !== code)
      return errorMessage("That code doesn’t match. Try again.");
    onVerified();
  };
}

function googleDemo(register, afterEmail) {
  const form = accessScreen(
    "Continue with Google",
    `
 <p>Simulated account selection. This demo uses a sample verified email.</p>
 <button class="outline google" type="submit">Ada · ada@example.com</button>
 <button class="swap" type="button" onclick="showAuth(${register})">Cancel</button>`,
  );
  form.onsubmit = (e) => {
    e.preventDefault();
    afterEmail("ada@example.com");
  };
}

function verified(register, contact, phone = "") {
  if (register) {
    pendingIdentity = contact;
    pendingPhone = phone;
    setSignedOut(true);
    history.replaceState({}, "", "#welcome");
    return startSetup();
  }
  if (
    !hasProfile ||
    (!pendingGoogle &&
      identity.includes("@") &&
      identity.replace(/^Google · /, "") !== contact)
  )
    return errorMessage(
      "No matching profile on this browser. Try another method or sign up.",
    );
  // Existing demo profiles created before verification bind on their first sign-in.
  rememberIdentity(pendingGoogle ? identity : contact);
  pendingGoogle = "";
  setSignedOut(false);
  history.replaceState(
    { page: 0, chartType: 0, period: 0, query: "", campus: "" },
    "",
    "#me",
  );
  route();
}

// Shared picker for setup and editing. Only a selected result enters FormData.
function campusPicker(value) {
  return `<div class="campusField">Campus<input type="hidden" name="campus" value="${safe(value)}">
 <button id="campusTrigger" type="button" aria-expanded="false" aria-controls="campusMenu" onclick="openCampuses()"><span>${value || "Choose your campus"}</span>⌄</button>
 <div id="campusMenu" hidden><input type="search" aria-label="Search campuses" placeholder="Search campuses" oninput="filterCampuses(this.value)">
 <div id="campusResults"></div></div></div>`;
}
function openCampuses() {
  const menu = $("#campusMenu");
  if (!menu.hidden) return closeCampuses();
  menu.hidden = false;
  $("#campusTrigger").setAttribute("aria-expanded", "true");
  const search = $("#campusMenu input");
  search.value = "";
  filterCampuses("");
  search.focus();
  search.onkeydown = (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      $("#campusResults button")?.click();
    }
  };
  $(".campusField").onkeydown = (e) => {
    if (e.key === "Escape") {
      e.preventDefault();
      closeCampuses();
      $("#campusTrigger").focus();
    }
  };
  menu.scrollIntoView({ block: "nearest" });
}
function closeCampuses() {
  $("#campusMenu").hidden = true;
  $("#campusTrigger").setAttribute("aria-expanded", "false");
}
function filterCampuses(query) {
  $("#campusResults").innerHTML =
    schools
      .map((s, i) =>
        (s + " " + longNames[i])
          .toLowerCase()
          .includes(query.trim().toLowerCase())
          ? `<button type="button" aria-pressed="${s === $("[name=campus]").value}" onclick="chooseCampus(${i})">${s}<small>${longNames[i]}</small></button>`
          : "",
      )
      .join("") || '<small role="status">No matching campuses</small>';
}
function chooseCampus(index) {
  const input = $("[name=campus]");
  input.value = schools[index];
  input.dispatchEvent(new Event("input", { bubbles: true }));
  $("#campusTrigger span").textContent = input.value;
  closeCampuses();
  $("#campusTrigger").focus();
}
window.addEventListener?.("click", (e) => {
  if ($("#campusMenu") && !e.target.closest(".campusField")) closeCampuses();
});
