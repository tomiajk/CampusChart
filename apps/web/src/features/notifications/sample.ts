import type { Role, Saved } from "../account/model";
import { history, campus } from "../charts/history";
import { artists, songs } from "../charts/sample";
import { followingSample } from "../discovery/library";
import { getDemo, saveDemo } from "../account/demo";
import { type Local, type Topic } from "./model";
import type { DemoSong } from "../studio/model";

type Content = Pick<Local, "title" | "body" | "href">;
export function example(
  saved: Saved,
  role: Role,
  topic: Topic,
): Content | undefined {
  const owner = saved.role === role ? saved : saved.alternate;
  const school = owner?.campus || saved.campus;
  const follows = artists.map((_, i) => i).filter(followingSample);
  const leader = follows.find((i) => history(i, null, 0, true)[0] === 1);
  const chart = "/?campus=" + encodeURIComponent(school);
  switch (topic) {
    case "charts":
      return {
        title: "The weekly chart is out",
        body: "7–13 December 2026 · See the nationwide top artists.",
        href: "/",
      };
    case "campus":
      return {
        title: school + " chart update",
        body: "See which songs are leading on your campus.",
        href: chart + "&tab=songs",
      };
    case "awards":
      return {
        title: "New medal unlocked",
        body:
          role === "artist"
            ? "Monthly champion · View your collection."
            : "First step · Welcome to CampusCharts.",
        href:
          role === "artist"
            ? "/artists/sample-0/medals"
            : "/account#achievements",
      };
    case "rank": {
      const [rank, last] = history(0, null, 0);
      return {
        title: "You’re #" + rank + " nationwide",
        body: "Last week you were #" + last + ". See your chart history.",
        href: "/artists/sample-0",
      };
    }
    case "submissions":
      return {
        title: "Release published",
        body: songs[0][0] + " is on your artist profile.",
        href: "/account/studio/00000000-0000-4000-8000-000000000000",
      };
    case "student":
      return {
        title:
          owner?.previewVerifiedCampus === school
            ? "Student verification approved"
            : "Campus verification required",
        body: school + " · View student status.",
        href: "/account/verification/status",
      };
    case "releases":
      if (follows.length) {
        const i = follows[0];
        return {
          title: "New music from " + artists[i],
          body: songs[i][0] + " · Open song details.",
          href: "/songs/sample-" + i,
        };
      }
      break;
    case "leaders":
      if (leader !== undefined)
        return {
          title: artists[leader] + " is #1 at " + campus(leader),
          body: "See this week’s campus chart.",
          href: "/?campus=" + campus(leader),
        };
  }
}
export function rows(saved: Saved, role: Role): Local[] {
  const existing = saved.inboxes?.[role];
  if (existing) return existing;
  const seed: Topic[] =
    role === "artist"
      ? ["rank", "charts", "awards", "student"]
      : ["releases", "charts", "campus", "leaders", "awards"];
  return seed.flatMap((topic, i) => {
    const entry = example(saved, role, topic);
    if (!entry || saved.alerts?.[role + "." + topic] === false) return [];
    const date = new Date(
      Date.now() - [5, 42, 140, 1520, 1900][i] * 60000,
    ).toISOString();
    return [
      {
        ...entry,
        id: String(seed.length - i),
        topic,
        role,
        created_at: date,
        read_at: i >= 3 ? date : null,
      },
    ];
  });
}
export function initialize() {
  const saved = getDemo();
  if (!saved?.active) return;
  if (!saved.inboxes?.[saved.role]) {
    saved.inboxes = { ...saved.inboxes, [saved.role]: rows(saved, saved.role) };
    saveDemo(saved);
  }
  return saved;
}
export function deliver(
  saved: Saved,
  role: Role,
  topic: Topic,
  content: Content,
) {
  if (saved.alerts?.[role + "." + topic] === false) return saved;
  const list = rows(saved, role);
  const entry: Local = {
    ...content,
    id: String(BigInt(list[0]?.id ?? "0") + BigInt(1)),
    role,
    topic,
    created_at: new Date().toISOString(),
    read_at: null,
  };
  return { ...saved, inboxes: { ...saved.inboxes, [role]: [entry, ...list] } };
}
// Persist the draft and its decision in a single preview-account write. Editing links alone is not a submission.
export function releaseAlerts(
  saved: Saved,
  before: DemoSong | undefined,
  next: DemoSong,
) {
  const recent = next.submissions[0];
  if (
    !recent ||
    recent.revision !== next.head ||
    (recent.state === before?.submissions[0]?.state &&
      recent.id === before?.submissions[0]?.id)
  )
    return saved;
  const heading: Record<string, string> = {
    submitted: "Submission received",
    published: "Release published",
    changes_requested: "Changes requested",
  };
  const title = heading[recent.state];
  if (!title) return saved;
  const song = next.metadata.title || "Untitled";
  const result = deliver(saved, "artist", "submissions", {
    title,
    body: song + " · View release details.",
    href: "/account/studio/" + next.id,
  });
  if (recent.state === "published" && !before?.published && followingSample(0))
    return deliver(result, "fan", "releases", {
      title: "New music from " + saved.name,
      body: song + " · View artist profile.",
      href: "/artists/sample-0",
    });
  return result;
}
