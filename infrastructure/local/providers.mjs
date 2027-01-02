import assert from "node:assert/strict";

// Synthetic identifiers only. Exercise normalization without contacting a provider.
const versions = [
  [
    "spotify",
    "https://open.spotify.com/track/1234567890123456789012?si=removed",
    "https://open.spotify.com/track/1234567890123456789012",
  ],
  [
    "youtube",
    "https://youtu.be/abc123def45?si=removed",
    "https://www.youtube.com/watch?v=abc123def45",
  ],
  [
    "apple",
    "https://music.apple.com/ng/album/example/123?i=456&at=removed",
    "https://music.apple.com/ng/song/456",
  ],
  [
    "soundcloud",
    "https://soundcloud.com/local-artist/echo?utm_source=removed",
    "https://soundcloud.com/local-artist/echo",
  ],
  [
    "audiomack",
    "https://audiomack.com/local-artist/song/echo",
    "https://audiomack.com/local-artist/song/echo",
  ],
];

export async function profileLinks({
  page,
  origin,
  read,
  mutate,
  button,
  verificationCode,
  manualOnly,
}) {
  const { capabilities } = await read("capabilities");
  for (const provider of [
    "profile_links",
    "song_links",
    ...versions.map((v) => v[0]),
  ]) {
    assert.ok(capabilities.includes("integrations." + provider), provider);
  }
  const artist = (await read("me/profiles/artist")).artist_id;
  const url = "https://open.spotify.com/artist/1234567890123456789012";
  await page.goto(origin + "/account/platforms", {
    waitUntil: "domcontentloaded",
  });
  const paused = page.getByText(/Channel connections are unavailable/);
  if (manualOnly) {
    await paused.waitFor();
    await page.getByRole("link", { name: "Link an artist profile" }).click();
    await page.waitForURL("**/account/platforms#profile-links");
    assert.equal(await button("Connect YouTube").count(), 0);
    for (const feature of [
      "account_connections",
      "imports",
      "analytics",
      "manual_refresh",
    ]) {
      assert.ok(!capabilities.includes("integrations." + feature));
    }
    // Owners can still inspect and revoke prior grants while OAuth is paused.
    assert.deepEqual(await read("me/connections"), []);
    const denied = await page.request.post(origin + "/v1/me/connections/youtube", {
      headers: { Origin: origin, "X-CC-Request": "1" }, data: {},
    });
    assert.equal(denied.status(), 405);
  } else {
    await button("Connect YouTube").waitFor();
    // Simulate a pause, then restore the real server configuration.
    const endpoint = "**/v1/capabilities";
    await page.route(endpoint, (route) =>
      route.fulfill({
        json: {
          capabilities: capabilities.filter(
            (c) => c !== "integrations.account_connections",
          ),
        },
      }),
    );
    await button("Refresh connections").click();
    await paused.waitFor();
    assert.equal(await button("Connect YouTube").count(), 0);
    await page.unroute(endpoint);
    await button("Refresh connections").click();
    await button("Connect YouTube").waitFor();
    for (const flag of [
      "integrations.analytics",
      "integrations.manual_refresh",
      "analytics.providers",
    ])
      assert.ok(capabilities.includes(flag), flag);
    await mutate(
      "POST",
      "/me/connections/youtube",
      () => button("Connect YouTube").click(),
      403,
    );
    await mutate(
      "POST",
      "/auth/challenges",
      () => button("Send verification code").click(),
      202,
    );
    await page
      .getByLabel("Verification code", { exact: true })
      .fill(await verificationCode());
    await mutate(
      "POST",
      "/auth/verify",
      () => button("Verify account").click(),
      204,
    );
    const { authorization_url } = await mutate(
      "POST",
      "/me/connections/youtube",
      () => button("Connect YouTube").click(),
    );
    const urlParams = new URL(authorization_url).searchParams;
    assert.equal(urlParams.get("client_id"), "local-channel");
    assert.ok(urlParams.get("code_challenge"));
    const callback =
      origin +
      "/v1/connections/youtube/callback?code=local-consent&state=" +
      encodeURIComponent(urlParams.get("state"));
    assert.equal((await page.request.get(callback)).status(), 200);
    assert.equal((await page.request.get(callback)).status(), 409);
    await button("Refresh connections").click();
    await button("Disconnect").waitFor();
    console.log("Local channel consent and callback replay protection passed");
  }
  const edit = page.getByRole("button", { name: /Spotify/ });
  await edit.click();
  await page.locator("input[name=url]").fill(url + "?si=removed");
  await mutate("PATCH", "me/profiles/artist", () =>
    button("Save link").click(),
  );
  await page.getByText("Profile link saved.", { exact: true }).waitFor();
  assert.equal((await read("artists/" + artist)).streaming_links.spotify, url);
  await page.reload({ waitUntil: "domcontentloaded" });
  await edit.click();
  assert.equal(await page.locator("input[name=url]").inputValue(), url);
  await mutate("PATCH", "me/profiles/artist", () =>
    button("Remove link").click(),
  );
  assert.ok(!(await read("artists/" + artist)).streaming_links?.spotify);
  console.log("Profile links passed");
}

export function platformVersions({
  manualOnly,
  page,
  browser,
  origin,
  read,
  mutate,
  button,
  review,
  worker,
  id,
}) {
  const owner = "me/songs/" + id + "/links";
  const published = "songs/" + id + "/links";
  const area = page.locator(".songLinksCC");
  const card = (url) => area.locator(".versionCC").filter({ hasText: url });
  const api = origin + "/v1/";
  const headers = {
    Origin: origin,
    "X-CC-Request": "1",
    "X-CC-Reason": "local-attribution",
  };
  const evidence = "Private fixture authorization";
  const post = async (path, data, status) => {
    const r = await page.request.post(api + path, { headers, data });
    assert.equal(r.status(), status, path);
  };
  async function refresh(url, label) {
    await button("Refresh versions").click();
    await card(url).getByText(label, { exact: true }).waitFor();
  }
  async function claim([provider, raw, url], ask = false) {
    await area.getByRole("button", { name: /Link version/ }).click();
    await area.locator("input[name=url]").fill(raw);
    assert.equal(await area.getByText("From connected accounts").count(), 0);
    const preview = await mutate(
      "POST",
      owner + "/preview",
      () => button("Preview link").click(),
      201,
    );
    assert.equal(preview.destination.provider, provider);
    assert.equal(preview.destination.url, url);
    const claimId = preview.claim_id;
    const confirm = async (label) => {
      await area.locator("form input[type=checkbox]").check();
      await mutate("POST", owner, () => button(label).click(), 204);
      await card(url).getByText("Ownership pending").waitFor();
    };
    await confirm("Link version");
    const decision = "links/" + claimId + "/decisions";
    const queued = async () => {
      const row = (await review("links")).find((r) => r.id === claimId);
      assert.equal(row.song, id);
      assert.equal(row.state, "pending");
      return row;
    };
    let row = await queued();
    if (ask) {
      await post(owner, { claim_id: claimId, declaration: true }, 409);
      await post(
        "me/links/" + claimId + "/prefer",
        { version: row.version },
        409,
      );
      await post(
        "staff/" + decision,
        {
          version: row.version,
          decision: "confirmed",
          reason: "Owner attempt",
        },
        403,
      );
      await review(
        decision,
        {
          version: row.version,
          decision: "evidence_required",
          reason: "Attach permission",
        },
        204,
      );
      await refresh(url, "evidence required");
      await card(url).locator("input[name=evidence]").fill(evidence);
      await confirm("Resubmit for review");
      row = await queued();
      assert.equal(row.evidence, evidence);
    } else {
      assert.ok(!(await read(published)).some((l) => l.id === claimId));
    }
    const approve = {
      decision: "confirmed",
      version: row.version,
      reason: "Fixture recording reviewed",
    };
    await review(decision, approve, 204);
    if (ask) await review(decision, approve, 409);
    await refresh(url, "Ownership confirmed");
    console.log(provider + " claim confirmed");
  }
  return {
    async conflict(otherId) {
      // A second song cannot acquire an already assigned Spotify recording.
      const other = "me/songs/" + otherId + "/links";
      const res = await page.request.post(api + other + "/preview", {
        headers,
        data: { url: versions[0][1] },
      });
      assert.equal(res.status(), 201);
      const { claim_id } = await res.json();
      await post(other, { claim_id, declaration: true }, 204);
      const row = (await review("links")).find((r) => r.id === claim_id);
      assert.equal(row.song, otherId);
      await review(
        "links/" + claim_id + "/decisions",
        {
          decision: "confirmed",
          version: row.version,
          reason: "Conflicting assignment",
        },
        409,
      );
      assert.equal((await read(other))[0].state, "pending");
      assert.ok((await read(published)).some((l) => l.provider === "spotify"));
    },
    async beforePublication() {
      await post(
        owner + "/preview",
        { url: "https://youtube.com.evil.test/watch?v=abc123def45" },
        422,
      );
      await claim(versions[0], true);
      await read(published, 404);
    },
    async afterPublication() {
      for (const v of versions.slice(1)) await claim(v);
      const links = await read(published);
      assert.equal(links.length, versions.length);
      assert.ok(!JSON.stringify(links).includes(evidence));
      for (const [provider, , url] of versions)
        assert.equal(links.find((l) => l.provider === provider).url, url);
      for (const [provider, , url] of versions.slice(0, 2)) {
        await mutate(
          "POST",
          "/prefer",
          () =>
            card(url).getByRole("button", { name: "Make preferred" }).click(),
          204,
        );
        await card(url)
          .getByText(/Preferred/)
          .waitFor();
        const order = await read(published);
        assert.equal(order[0].provider, provider);
        assert.equal(order.filter((l) => l.preferred).length, 1);
      }
      const listener = await read(published + "?provider=apple");
      assert.equal(listener[0].provider, "apple");
      assert.equal(listener[1].provider, "youtube");
      const guest = await browser.newPage({ ignoreHTTPSErrors: true });
      try {
        await guest.goto(origin + "/songs/" + id, {
          waitUntil: "domcontentloaded",
        });
        await guest
          .getByText("CreditGuest · featured", { exact: true })
          .waitFor();
        const art = guest.getByAltText("Song artwork");
        assert.equal(
          await art.evaluate(async (img) => {
            await img.decode();
            return img.naturalWidth;
          }),
          256,
        );
        const section = guest.locator("section").filter({
          has: guest.getByRole("heading", { name: "Find this song" }),
        });
        await section.waitFor();
        assert.deepEqual(
          await section
            .locator("a")
            .evaluateAll((rows) => rows.map((a) => a.href)),
          (await read(published)).map((l) => l.url),
        );
      } finally {
        await guest.close();
      }
      await page.reload({ waitUntil: "domcontentloaded" });
      const preferred = card(versions[1][2]);
      const videoClaim = listener[1].id;
      const stats = "me/links/" + videoClaim + "/analytics",
        report = "me/songs/" + id + "/provider-stats";
      const click = (name) =>
        preferred.getByRole("button", { name, exact: true }).click();
      await read(stats, manualOnly ? 405 : 404);
      if (manualOnly) {
        assert.equal(
          await preferred
            .getByRole("button", { name: "Check statistics" })
            .count(),
          0,
        );
        await read(report, 404);
      } else {
        await click("Check statistics");
        await mutate(
          "POST",
          stats,
          () =>
            preferred
              .getByRole("button", { name: /Enable statistics/ })
              .click(),
          204,
        );
        assert.equal((await read(stats)).status, "pending");
        await worker();
        await click("Check statistics");
        await preferred.getByText("4321", { exact: true }).waitFor();
        await preferred.getByText("hidden", { exact: true }).waitFor();
        await preferred.getByText("0", { exact: true }).waitFor();
        const current = await read(stats);
        assert.equal(current.status, "current");
        assert.equal(current.comments, 0);
        assert.equal(current.likes, null);
        assert.equal(current.unavailable.likes, "hidden");
        await button("View provider report").click();
        await page
          .getByRole("heading", { name: "Provider observations" })
          .waitFor();
        const [observation] = (await read(report)).observations;
        assert.equal(observation.views, 4321);
        assert.equal(observation.likes_reason, "hidden");
        const refreshStats = () => click("Refresh from YouTube");
        await mutate("POST", "/refresh", refreshStats, 204);
        await mutate("POST", "/refresh", refreshStats, 429);
        await preferred.getByText(/Allow one hour/).waitFor();
        await worker();
        assert.notEqual((await read(stats)).succeeded_at, current.succeeded_at);
        await click("Check statistics");
        await mutate("DELETE", stats, () => click("Remove statistics"), 204);
        await read(stats, 404);
        assert.deepEqual((await read(report)).observations, []);
        const settings = await page.context().newPage();
        await settings.goto(origin + "/account/platforms");
        await settings
          .getByRole("button", { name: "Disconnect", exact: true })
          .click();
        await settings
          .getByRole("button", { name: "Confirm disconnect" })
          .click();
        await settings
          .getByRole("button", { name: "Disconnect", exact: true })
          .waitFor({ state: "detached" });
        await settings.close();
        assert.deepEqual(await read("me/connections"), []);
        await worker();
        assert.ok((await read(published)).some((l) => l.id === videoClaim));
        console.log(
          "Provider consent, sync, reporting, refresh cooldown, withdrawal and disconnect passed",
        );
      }
      await preferred.getByText(/Preferred/).waitFor();
      await preferred
        .getByRole("button", { name: "Unlink", exact: true })
        .click();
      await mutate(
        "DELETE",
        "/me/links/" + listener[1].id,
        () => button("Confirm unlink").click(),
        204,
      );
      await preferred.getByText("revoked", { exact: true }).waitFor();
      const remaining = await read(published);
      assert.equal(remaining.length, 4);
      assert.ok(
        !remaining.some((l) => l.preferred || l.provider === "youtube"),
      );
      console.log("Platform versions and preferences passed");
    },
  };
}
