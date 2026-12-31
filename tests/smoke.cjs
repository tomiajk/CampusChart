const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

// Use the shell's actual load order and a shared global scope, like classic browser scripts.
// These stand-ins capture markup only. They do not parse HTML or simulate layout.
const elements = new Map();
const document = {
  body: { classList: { toggle() {} } },
  querySelectorAll: () => [],
  querySelector(selector) {
    if (!elements.has(selector)) elements.set(selector, { close() {} });
    return elements.get(selector);
  },
};
const location = { hash: "" };
const context = vm.createContext({
  URL,
  structuredClone,
  document,
  location,
  localStorage: {
    getItem: (key) =>
      ["cc.identity", "cc.onboarded"].includes(key) ? "demo@example.com" : null,
  },
  history: {},
  window: {},
  scrollTo() {},
});
const run = (source) => vm.runInContext(source, context);
const shell = fs.readFileSync("index.html", "utf8");
for (const [, file] of shell.matchAll(/<script src="([^"]+)"/g)) {
  vm.runInContext(fs.readFileSync(file, "utf8"), context, { filename: file });
}
const main = () => document.querySelector("main").innerHTML;
assert.match(main(), /Weekly chart/);

// The same artist should keep their score when the chart is narrowed to a campus.
const score = run("score(3)");
run("campus=school(3)");
assert.equal(run("score(3)"), score);
assert.ok(run("list().includes(3) && list().length < names.length"));
run("campus=''; period=1; route()");
assert.match(main(), /Monthly chart/);
for (const [hash, pattern] of Object.entries({
  "#artist/0": /profilepic/,
  "#song/0/0": /After Hours/,
  "#medals/0": /All medals/,
  "#me": /accountgrid/,
  "#me/edit": /edituser/,
  "#me/settings": /pref/,
})) {
  location.hash = hash;
  run("route()");
  assert.match(main(), pattern);
}
location.hash = "#me";
run("switchUser('artist')");
assert.match(main(), /Performance/);
assert.match(run("shareScreen(0)"), /shareart/);

// Parse the plugin without running Figma-specific operations.
const manifest = require("../CampusCharts-Figma/manifest.json");
new vm.Script(fs.readFileSync("CampusCharts-Figma/" + manifest.main, "utf8"));
console.log("CampusCharts smoke checks passed.");

// Share parameters and country-specific paths must not create a second version.
for (const [url, key] of [
  [
    "https://open.spotify.com/track/1234567890123456789012?si=x",
    "0:1234567890123456789012",
  ],
  ["https://music.apple.com/ng/album/track/123?i=456", "1:456"],
  ["https://music.apple.com/us/song/song-name/456", "1:456"],
  ["https://youtu.be/abcdefghijk?t=30", "2:abcdefghijk"],
  ["https://music.youtube.com/watch?v=abcdefghijk", "2:abcdefghijk"],
  ["https://soundcloud.com/name/track?utm_source=x", "3:/name/track"],
  ["https://audiomack.com/name/song/track", "4:/name/song/track"],
]) {
  const parsed = run("trackLink(" + JSON.stringify(url) + ")");
  assert.equal(parsed.key, key);
  assert.equal(parsed.pending, true);
}
for (const url of [
  "https://music.apple.com/ng/album/test/123",
  "https://youtube.com/playlist?list=123",
  "https://soundcloud.com/artist/sets/test",
  "https://youtu.be.example.org/abcdefghijk",
  "https://audiomack.com/artist",
]) {
  assert.equal(run("trackLink(" + JSON.stringify(url) + ")"), null);
}
console.log("Platform URL checks passed.");

// External accounts and analytics must never affect the chart fixtures.
run("location.hash='';page=0; campus=''; period=0; chartType=0; route()");
assert.match(main(), /Only activity on CampusCharts/);
const snapshot = "JSON.stringify([order(),list().map(score)])";
for (const kind of [0, 1]) {
  run("chartType=" + kind);
  const before = run(snapshot);
  run(
    "studio().states[2]='Expired'; studio().songs[0].versions[0].stats=['99999999','Hidden','Unavailable']",
  );
  assert.equal(run(snapshot), before);
  run("delete user.studio");
  assert.equal(run(snapshot), before);
}
console.log("Chart isolation checks passed.");

// Compare each chart slot to the detail model, including track changes and gaps.
for (const periodIndex of [0, 1, 2]) {
  const count = run("editionCounts[" + periodIndex + "]");
  for (let index = 0; index < count; index++)
    for (const kind of [0, 1])
      for (const scope of ["", "FUTA", "UNILAG", "OAU"]) {
        const args = [kind, periodIndex, index, JSON.stringify(scope)].join(
          ",",
        );
        const ids = run("snapshot(" + args + ")");
        assert.ok(ids.length > 0 && new Set(ids).size === ids.length);
        ids.forEach((artist, rank) => {
          const track = kind
            ? run("trackAt(" + artist + "," + index + ")")
            : null;
          const stats = run(
            "historyStats(" +
              artist +
              "," +
              track +
              "," +
              periodIndex +
              "," +
              index +
              "," +
              JSON.stringify(scope) +
              ")",
          );
          assert.equal(stats.current, rank + 1);
          assert.ok(stats.count <= count - index && stats.peak <= rank + 1);
          if (index === count - 1) assert.equal(stats.peak, rank + 1);
        });
      }
}
assert.equal(run("historyStats(8,null,0,0).change"), "New");
assert.equal(run("historyStats(7,null,0,0).change"), "Re-entry");
console.log("Archive consistency checks passed.");
