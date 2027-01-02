import assert from "node:assert/strict";

export async function connected(page, responses, id, second) {
  const origin = new URL(page.url()).origin;
  const visit = (path) => page.goto(origin + path);
  const button = (name) => page.getByRole("button", { name, exact: true });
  const press = (name) => button(name).click();
  const fill = (label, value) =>
    page.getByLabel(label, { exact: true }).fill(value);
  const active = new Set();
  const calls = [];
  const preferences = {
    search_history: true,
    recent_views: true,
    recent_opens: true,
    recommendations: true,
  };
  let owner = false,
    slot = null,
    searches = ["Jazzy"];
  let guest = true,
    offline = true,
    deny = true;
  const feed = responses["/v1/me/following"];
  responses["/v1/me/following"] = [];
  await page.route("**/v1/**", (route) => {
    const req = route.request(),
      { pathname, searchParams: q } = new URL(req.url());
    const send = (status, json) => route.fulfill({ status, json });
    if (req.method() !== "GET")
      assert.equal(req.headers()["x-cc-request"], "1");
    if (pathname === "/v1/capabilities") return send(200, responses[pathname]);
    if (pathname === "/v1/me/preferences") {
      if (req.method() === "PATCH")
        Object.assign(preferences, req.postDataJSON());
      return send(200, preferences);
    }
    if (pathname === "/v1/me/searches") {
      if (req.method() === "GET")
        return send(
          200,
          searches.map((target, i) => ({
            id: String(i + 1),
            type: "search",
            target,
          })),
        );
      searches = req.method() === "DELETE" ? [] : [req.postDataJSON().query];
      return route.fulfill({ status: 204 });
    }
    if (pathname === "/v1/me/discovery")
      return send(200, [{ name: "Personal pick", id, reason: "genre" }]);
    if (pathname.startsWith("/v1/me/recaps/")) {
      if (pathname.endsWith("/card"))
        return route.fulfill({
          status: 200,
          contentType: "image/png",
          path: "public/chart-192.png",
        });
      return send(200, {
        likes: 2,
        saves: 3,
        favourites: 4,
        follows: 5,
        genres: { Alté: 7 },
      });
    }
    if (pathname === "/v1/me/history/view")
      return send(200, [
        {
          id: "1",
          name: "Earlier visit",
          occurred_at: "2026-12-31T23:30:00Z",
          provider: null,
        },
      ]);
    if (pathname === "/v1/me/history/outbound") return send(200, []);
    if (pathname === "/v1/me/profiles/artist" && req.method() === "POST") {
      const body = req.postDataJSON();
      assert.equal(body.version, 1);
      assert.equal(body.username, "fixture_fan");
      assert.equal(body.institution_id, id);
      owner = true;
    }
    if (pathname === "/v1/me/profiles/artist" && owner)
      return send(200, {
        artist_id: id,
        username: "fixture_fan",
        role: "artist",
        version: 2,
        institution_id: id,
        suspended: false,
      });
    if (pathname === "/v1/me/badges")
      return send(200, {
        history_count: 2,
        items: [null, "2026-12-22T12:00:00Z"].map((revoked_at, i) => ({
          id: String(i + 1),
          subject: "artist",
          subject_id: id,
          code: i ? "past_award" : "current_award",
          revoked_at,
          slot: i ? null : slot,
          earned_at: "2026-12-21T12:00:00Z",
        })),
      });
    if (pathname === "/v1/me/badges/pins/2") {
      assert.equal(req.method(), "PUT");
      assert.equal(req.postDataJSON().award_id, slot ? "" : "1");
      slot = slot ? null : 2;
      return route.fulfill({ status: 204 });
    }
    if (pathname === "/v1/me/role")
      return send(200, { role: owner ? "artist" : "fan" });
    if (pathname === "/v1/me/profiles/fan")
      return send(200, {
        role: "fan",
        username: "fixture_fan",
        version: 1,
        institution_id: id,
        suspended: false,
      });
    if (pathname.startsWith("/v1/auth/")) {
      const body = req.postDataJSON();
      calls.push([pathname, body]);
      if (offline) {
        offline = false;
        return send(404, {});
      }
      if (body.purpose === "manual") return send(202, { review_id: id });
      if (pathname.endsWith("recovery")) return send(202, { challenge_id: id });
      if (body.purpose === "recover_phone")
        return send(202, { challenge_id: second });
      if (body.code !== "123456") return send(401, {});
      return send(200, { account_id: id, session_id: second });
    }
    if (pathname === "/v1/me/library") {
      if (guest) return send(401, {});
      const action = q.get("action"),
        type = q.get("type");
      const key = action + "/" + type + "/" + id;
      if (type === "song" && !q.get("cursor"))
        return send(200, {
          items: [{ id: second, available: false, name: null }],
          next_cursor: "next+",
        });
      return send(200, {
        items: active.has(key)
          ? [{ action, type, id, name: "Fixture " + type, available: true }]
          : [],
        next_cursor: "",
      });
    }
    if (pathname.startsWith("/v1/me/library/")) {
      if (deny) {
        deny = false;
        return send(403, {});
      }
      const key = pathname.slice("/v1/me/library/".length);
      if (req.method() === "PUT") active.add(key);
      else {
        assert.equal(req.method(), "DELETE");
        active.delete(key);
      }
      responses["/v1/me/following"] = active.has("follow/artist/" + id)
        ? feed
        : [];
      return route.fulfill({ status: 204 });
    }
    return send(404, {});
  });
  await visit("/artists/" + id);
  await page.getByText(/Sign in to follow/).click();
  await press("Recover account");
  await fill("Email address", "fan@example.org");
  await press("Send recovery code");
  await page.getByText(/feature is unavailable/).waitFor();
  await page.getByLabel("I can’t access either").check();
  await fill("Email where support can reach you", "fan@example.org");
  await press("Request review");
  await page.getByText(/does not grant access/).waitFor();
  assert.equal(new URL(page.url()).pathname, "/sign-in");
  await press("Back to sign in");
  await press("Recover account");
  await page.getByLabel("Recovery phone").check();
  await fill("Verified phone number", "08012345678");
  await press("Send recovery code");
  await fill("Recovery code", "123456");
  await fill("Authenticator or backup code (if enabled)", "987654");
  await fill("New email address", "new@example.org");
  await press("Verify phone");
  await page.getByText(/Verify your new email/).waitFor();
  assert.deepEqual(calls.at(-2), [
    "/v1/auth/recovery",
    { purpose: "recover_phone", target: "+2348012345678" },
  ]);
  assert.equal(calls.at(-1)[1].factor, "987654");
  assert.equal(calls.at(-1)[1].new_email, "new@example.org");
  await fill("Recovery code", "123456");
  await press("Recover and sign in");
  await page.waitForURL(origin + "/account");
  assert.deepEqual(calls.at(-1), [
    "/v1/auth/verify",
    { purpose: "replacement", challenge_id: second, code: "123456" },
  ]);
  await visit("/sign-in");
  await press("Recover account");
  await fill("Email address", "fan@example.org");
  await press("Send recovery code");
  await fill("Recovery code", "000000");
  await press("Recover and sign in");
  await page.getByText(/Could not complete recovery/).waitFor();
  await fill("Recovery code", "123456");
  await press("Recover and sign in");
  await page.waitForURL(origin + "/account");
  assert.equal(calls.at(-1)[1].purpose, "recover_email");
  guest = false;
  await page.context().addCookies([
    {
      name: "__Host-cc-access",
      value: "fixture",
      domain: new URL(origin).hostname,
      path: "/",
      secure: true,
      httpOnly: true,
      sameSite: "Lax",
    },
  ]);
  const checkFeed = async (pattern) => {
    const response = await fetch(origin + "/following", {
      headers: { cookie: "__Host-cc-access=fixture" },
    });
    assert.match(await response.text(), pattern);
  };
  for (const [type, pairs] of [
    [
      "artist",
      [
        ["Follow", "Following"],
        ["Like", "Liked"],
        ["Favourite", "Favourited"],
      ],
    ],
    [
      "song",
      [
        ["Save", "Saved"],
        ["Like", "Liked"],
      ],
    ],
  ]) {
    const path = "/" + type + "s/" + id;
    await visit(path);
    if (type === "artist") {
      await press("Follow");
      await page.getByText(/action is unavailable/).waitFor();
      assert.equal(
        await button("Follow").getAttribute("aria-pressed"),
        "false",
      );
    }
    for (const [off, on] of pairs) {
      await press(off);
      await button(on).waitFor();
    }
    await page.reload();
    for (const [, on] of pairs) await button(on).waitFor();
    await visit("/account");
    await page
      .getByRole("button", {
        name: type === "artist" ? /Favourite artists/ : /Saved songs/,
      })
      .click();
    if (type === "song") await press("Next page");
    const entry = page.getByRole("link", { name: "Fixture " + type + " ↗" });
    await entry.click();
    await page.getByRole("link", { name: "Back to My library" }).click();
    await entry.waitFor();
    if (type === "song") await button("First page").waitFor();
    assert(!page.url().includes("next"));
    await entry.click();
    if (type === "artist") await checkFeed(/Fixture track/);
    for (const [off, on] of pairs) {
      await press(on);
      await button(off).waitFor();
    }
    assert.equal(active.size, 0);
    if (type === "artist") await checkFeed(/No recent releases/);
  }
  console.log("Verified recovery, private collections and following");
  await visit("/account");
  await press("My activity");
  await page.getByText("Earlier visit").waitFor();
  await page.getByText("1 Jan 2027").waitFor();
  await page.getByLabel("Activity type").selectOption("outbound");
  await page.getByText("No recent activity.").waitFor();
  await press("My medals");
  await page.getByText("current award").waitFor();
  assert.equal(await button("Pin medal").count(), 0);
  await page.getByRole("button", { name: /View recap/ }).click();
  await page.getByText("Alté · 7").waitFor();
  const download = page.waitForEvent("download");
  await press("Download recap PNG");
  assert.match(
    (await download).suggestedFilename(),
    /^CampusCharts-\d{4}\.png$/,
  );
  await visit("/explore");
  await page.getByRole("link", { name: /Personal pick/ }).waitFor();
  await button("Jazzy").waitFor();
  await press("Clear recent");
  await button("Jazzy").waitFor({ state: "detached" });
  assert.deepEqual(searches, []);
  await visit("/account/settings");
  await page.locator("summary").filter({ hasText: "Privacy" }).click();
  // Controlled inputs reflect the confirmed server response, not the
  // intermediate browser click while a preference update is pending.
  for (const [label, expected] of [
    ["Personalized suggestions", false],
    ["Pause recent searches", true],
  ]) {
    const control = page.getByLabel(label);
    await control.click();
    await control
      .and(
        page.locator(expected ? ":checked:enabled" : ":not(:checked):enabled"),
      )
      .waitFor();
  }
  assert.deepEqual(preferences, {
    recommendations: false,
    search_history: false,
    recent_views: true,
    recent_opens: true,
  });
  await visit("/explore");
  await page.getByRole("heading", { name: "Explore", exact: true }).waitFor();
  assert.equal(
    await page.getByRole("link", { name: /Personal pick/ }).count(),
    0,
  );
  await visit("/account");
  await press("Add artist profile");
  await press("Cancel artist setup");
  assert.equal(owner, false);
  await press("Add artist profile");
  await page.locator('[name="genre"]').fill("Soul");
  await press("Continue →");
  await press("Open my artist account →");
  await page.getByRole("heading", { name: "My music" }).waitFor();
  assert(owner);
  await press("My medals");
  await page.getByLabel(/Profile slot/).selectOption("2");
  await press("Pin medal");
  await button("Remove pin 2").waitFor();
  await page.reload();
  await press("My medals");
  await press("Remove pin 2");
  await button("Pin medal").waitFor();
  assert.equal(slot, null);
  console.log(
    "Verified activity, recap download, private award pins and discovery preferences",
  );
}
