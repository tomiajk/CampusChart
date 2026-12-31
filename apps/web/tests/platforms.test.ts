import assert from "node:assert/strict";
import test from "node:test";
import { profileURL, consentURL } from "../src/features/platforms/model";

test("artist links discard tracking and keep provider identities separate", () => {
  assert.equal(
    profileURL("apple", "https://music.apple.com/ng/artist/ada/123?at=1"),
    "https://music.apple.com/ng/artist/123",
  );
  assert.equal(
    profileURL("youtube", "https://music.youtube.com/@ada"),
    "https://www.youtube.com/@ada",
  );
  assert.equal(
    profileURL("audiomack", "https://audiomack.com/ada/"),
    "https://audiomack.com/ada",
  );
  for (const raw of [
    "https://soundcloud.com.evil.example/ada",
    "https://soundcloud.com/ada/track",
    "https://soundcloud.com/login",
    "https://soundcloud.com/ada?secret_token=x",
    "https://user@soundcloud.com/ada",
    "http://soundcloud.com/ada",
    "https://audiomack.com/ada",
  ])
    assert.equal(profileURL("soundcloud", raw), undefined);
});

test("consent links must use the Google OAuth endpoint", () => {
  const url = "https://accounts.google.com/o/oauth2/v2/auth?state=demo";
  assert.equal(consentURL({ authorization_url: url }), url);
  for (const raw of [
    url.replace("https", "http"),
    url.replace(".com", ".com.example"),
    url.replace("/auth", "/other"),
    url.replace("accounts", "user@accounts"),
  ])
    assert.throws(() => consentURL({ authorization_url: raw }));
});
