"use client";
import { Loading } from "../../components/loading";
import { Invitations } from "./invitations";
import Link from "next/link";
import { Report } from "../moderation/report";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { ArrowLeft, Disc3 } from "lucide-react";
import { uuid } from "../../lib/charts";
import { AccountError, currentAccount, request } from "../../services/account";
import { getDemo } from "../account/demo";
import { Library, root } from "./library";
import { catalogue, storeSong, examples } from "./preview";
import { Editor } from "./editor";

import { Versions } from "./links";
import {
  terms,
  type Terms,
  complete,
  detail,
  creditStatus,
  latest,
  locked,
  status,
  transition,
  version,
  type Action,
  type Claim,
  type Data,
  type DemoSong,
  type Song,
} from "./model";

async function readSong(id: string, sample: boolean) {
  if (!uuid.safeParse(id).success) throw Error();
  const song = sample
    ? catalogue().find((row) => row.id === id)
    : detail.parse(await request("me/songs/" + id));
  if (!song || song.id !== id) throw Error();
  return song;
}
export function Studio({ sample, id }: { sample: boolean; id?: string }) {
  const router = useRouter();
  const [artist, set] = useState("");
  const [song, load] = useState<Song | DemoSong>();
  const [error, warn] = useState("");
  const [busy, wait] = useState(false);
  const [screen, go] = useState<
    "start" | "edit" | "detail" | "review" | "decision"
  >(id === "new" ? "start" : "detail");
  const [suggestion, suggest] = useState("");
  const [choices, options] = useState<Terms>(sample ? examples : []);
  const [links, link] = useState<Claim[]>([]);
  const requestId = useRef("");
  const demo = song && "links" in song ? song : undefined;
  const submission = song && latest(song);
  useEffect(() => {
    let active = true;
    async function init() {
      const saved = sample ? getDemo() : undefined;
      if (sample && !saved?.active) {
        router.replace("/sign-in");
        return;
      }
      const profile = sample ? saved : await currentAccount();
      if (!active) return;
      if (profile?.role !== "artist") {
        router.replace("/account");
        return;
      }
      if (id && id !== "new") {
        const result = await readSong(id, sample);
        if (!active) return;
        load(result);
        if (!sample)
          request("music/terms")
            .then((data) => {
              if (active) options(terms.parse(data));
            })
            .catch(() => {});
        if (
          location.search === "?review" &&
          complete(result.metadata) &&
          !locked(result) &&
          result.published !== result.head
        )
          go("review");
      }
      set(profile.name);
    }
    init().catch((e) => {
      if (!active) return;
      if (e instanceof AccountError && e.status === 401)
        router.replace("/sign-in");
      else warn("Studio unavailable. Check your artist access and try again.");
    });
    return () => {
      active = false;
    };
  }, [sample, id, router]);
  function fail(e: unknown) {
    warn(
      e instanceof AccountError
        ? e.status === 409
          ? "This version changed or cannot be updated. Reload the release and check its status."
          : e.status === 422
            ? "Check the release details, artwork and credit permissions."
            : e.message
        : e instanceof Error &&
            /^(Use a unique|This recording|Reload before)/.test(e.message)
          ? e.message
          : "Could not confirm this change. Reload the studio to check its status.",
    );
  }
  function changeLinks(rows: Claim[]) {
    if (!demo) {
      link(rows);
      return;
    }
    // Let the version editor keep its preview open if the saved draft changed.
    const next = { ...demo, links: rows, version: demo.version + 1 };
    storeSong(next, demo.version);
    load(next);
    warn("");
  }
  async function save(metadata: Data, review: boolean) {
    if (busy) return;
    wait(true);
    warn("");
    try {
      let target = song?.id;
      if (sample) {
        const next: DemoSong = demo
          ? transition(demo, metadata)
          : {
              id: crypto.randomUUID(),
              version: 1,
              head: 1,
              published: null,
              archived: false,
              metadata,
              links,
              submissions: [],
            };
        storeSong(next, demo?.version ?? 0);
        target = next.id;
      } else if (song) {
        await request("me/songs/" + song.id, "PATCH", {
          version: song.version,
          metadata,
        });
      } else {
        // Keep the same key for a retry after an ambiguous create response.
        requestId.current ||= crypto.randomUUID();
        target = version.parse(
          await request("me/songs", "POST", {
            request_id: requestId.current,
            metadata,
          }),
        ).id;
      }
      if (!target) throw Error();
      if (!song) {
        router.replace(root + "/" + target + (review ? "?review" : ""));
        return;
      }
      load(await readSong(target, sample));
      go(review ? "review" : "detail");
    } catch (e) {
      fail(e);
    } finally {
      wait(false);
    }
  }
  async function act(op: Action) {
    if (!song || busy) return;
    if (
      op === "restore" &&
      !sample &&
      !confirm("Restore the last approved release to your public profile?")
    )
      return;
    if (
      op === "archive" &&
      !confirm(
        "Archive this release? It will be hidden from your profile and kept in My music.",
      )
    )
      return;
    if (
      op === "delete" &&
      !confirm("Permanently delete this never-submitted draft?")
    )
      return;
    wait(true);
    warn("");
    try {
      if (demo) {
        const next = transition(demo, op);
        storeSong(next, demo.version);
        load(next);
      } else {
        if (sample || op === "publish" || op === "changes_requested")
          throw Error();
        const path = "me/songs/" + song.id;
        const body = { version: song.version };
        if (op === "delete") {
          await request(path, "DELETE", body);
          router.replace(root);
          return;
        }
        const endpoint =
          op === "withdraw" || op === "cancel"
            ? "me/submissions/" + submission?.id + "/" + op
            : path + "/" + op;
        await request(
          endpoint,
          "POST",
          op === "submit" ? { ...body, declaration: "v1" } : body,
        );
        load(await readSong(song.id, false));
      }
      go("detail");
    } catch (e) {
      fail(e);
    } finally {
      wait(false);
    }
  }
  function button(label: string, action: () => void, dark = false) {
    return (
      <button
        className={"dashButton" + (dark ? " blackCC" : "")}
        disabled={busy}
        onClick={action}
      >
        {label}
      </button>
    );
  }
  const d = song?.metadata;
  const credits = d?.credits
    ?.map((c) => (c.name || c.artist_id) + " (" + c.role + ")")
    .join(", ");
  const collaborators =
    song?.credits?.filter((c) => c.position > 0 && c.artist) ?? [];
  const blocked = collaborators.some((c) => c.accepted !== true);
  const frozen = song && locked(song);
  return (
    <div className="personal narrowCC studioCC">
      <div className="profileBar">
        <Link
          aria-label={id ? "My music" : "Artist dashboard"}
          href={id ? root : "/account"}
        >
          <ArrowLeft />
        </Link>
        <strong>
          {!id ? "Artist studio" : id === "new" ? "Add song" : "Manage release"}
        </strong>
        <span />
      </div>
      {!artist ? (
        !error && <Loading label="Loading studio…" overlay />
      ) : !id ? (
        <>
          <Link className="analyticsEntry" href="/account/analytics">
            Artist analytics <span>↗</span>
          </Link>
          <Library sample={sample} />
          {!sample && <Invitations />}
          <Link className="lineCC" href="/account/cases">
            Reports and appeals ›
          </Link>
          <Link className="lineCC" href="/account">
            Artist dashboard ›
          </Link>
        </>
      ) : screen === "start" ? (
        <>
          {sample && (
            <Versions local={links} change={changeLinks} suggest={suggest} />
          )}
          {!sample && (
            <div>
              <Link className="lineCC" href={root}>
                Choose an existing song ›
              </Link>
              Save new song details first, then link platform versions from the
              release.
            </div>
          )}
          {button(
            links.length || !sample
              ? "Enter song details"
              : "Enter details without a link",
            () => go("edit"),
            true,
          )}
        </>
      ) : screen === "edit" ? (
        <Editor
          sample={sample}
          name={artist}
          data={d ?? { title: suggestion, languages: sample ? [10] : [] }}
          fixture={demo?.fixture !== undefined}
          busy={busy}
          save={save}
          cancel={() => {
            warn("");
            go(song ? "detail" : "start");
          }}
        />
      ) : (
        song &&
        d && (
          <>
            <div className="releaseArt">
              <Disc3 size={164} />
              <h1>{d.title || "Untitled song"}</h1>
              <p>{artist}</p>
            </div>
            <Link
              className="analyticsEntry"
              href={"/account/analytics/" + song.id}
            >
              View song analytics <span>↗</span>
            </Link>
            <div className="releaseBox">
              <span className="studioStatus">{status(song)}</span>
              <h2>
                {screen === "review"
                  ? "Review submission"
                  : screen === "decision"
                    ? "Demo review"
                    : "Release details"}
              </h2>
              <p>
                {artist}
                {credits ? " · " + credits : ""}
              </p>
              <p>
                {[...(d.genres ?? []), ...(d.languages ?? [])]
                  .map((key) => choices.find((o) => o.id === key)?.name)
                  .filter(Boolean)
                  .map((label) => (
                    <span key={label}>{label} · </span>
                  ))}
                {d.release_date || "Date missing"} ·{" "}
                {d.explicit ? "Explicit" : "Clean"} ·{" "}
                {d.version_type?.replaceAll("_", " ")}
              </p>
              {screen === "review" && demo && (
                <p>
                  {demo.links.length
                    ? demo.links
                        .map((l) => l.provider + " · " + l.state)
                        .join(", ")
                    : "No platform links"}
                </p>
              )}
              {d.description && <p>{d.description}</p>}
              {d.copyright_owner && <small>© {d.copyright_owner}</small>}
              {song.published && !song.archived && (
                <p>
                  {song.head !== song.published &&
                    "The approved version stays visible during edits. "}
                  {!sample || demo?.fixture !== undefined ? (
                    <Link
                      href={
                        sample
                          ? "/songs/sample-0" +
                            (demo?.fixture ? "-" + demo.fixture : "")
                          : "/songs/" + song.id
                      }
                    >
                      View public song ↗
                    </Link>
                  ) : (
                    <span>Public preview · {demo?.approved?.title}</span>
                  )}
                </p>
              )}
              {submission?.reason && (
                <p>Reviewer feedback · {submission.reason}</p>
              )}
              {submission?.state === "scheduled" && submission.publish_at && (
                <p>
                  Scheduled for{" "}
                  {new Date(submission.publish_at).toLocaleString()}
                </p>
              )}
              {collaborators.map((c) => (
                <small key={c.position}>
                  Credit {c.position} · {creditStatus(c)}
                </small>
              ))}
              {screen === "review" ? (
                <form
                  className="joinForm"
                  onSubmit={(e) => {
                    e.preventDefault();
                    act("submit");
                  }}
                >
                  <p>
                    Only approved links appear publicly. Publishing does not
                    guarantee a chart position.
                  </p>
                  <label className="pick">
                    <input required type="checkbox" />I have authority to
                    submit, the details and credits are accurate, and I have
                    artwork rights and link permissions. This release meets
                    CampusCharts policies.
                  </label>
                  {blocked && (
                    <p>
                      Waiting for credits. Reload after acceptance or edit the
                      collaborator list.
                    </p>
                  )}
                  <button disabled={busy || blocked}>Submit release</button>
                  <button
                    type="button"
                    className="secondary"
                    disabled={busy}
                    onClick={() => go("edit")}
                  >
                    Edit details
                  </button>
                </form>
              ) : screen === "decision" && demo ? (
                <>
                  <p>
                    Simulated decision · Platform ownership is reviewed
                    separately.
                  </p>
                  {button("Approve and publish", () => act("publish"), true)}
                  {button("Request changes", () => act("changes_requested"))}
                  {button("Cancel", () => go("detail"))}
                </>
              ) : frozen ? (
                <>
                  {demo && button("Preview review", () => go("decision"), true)}
                  {submission?.state === "scheduled"
                    ? button("Cancel schedule", () => act("cancel"))
                    : button("Withdraw", () => act("withdraw"))}
                </>
              ) : (
                <>
                  {!song.archived &&
                    button(
                      song.published === song.head
                        ? "Edit release"
                        : submission
                          ? "Edit and resubmit"
                          : "Complete submission",
                      () => go("edit"),
                      true,
                    )}
                  {!song.archived &&
                    song.head !== song.published &&
                    complete(d) &&
                    button("Review submission", () => go("review"))}
                  {song.archived
                    ? button(
                        sample
                          ? "Restore as draft"
                          : "Restore published release",
                        () => act("restore"),
                      )
                    : demo?.fixture === undefined &&
                      (sample || song.published) &&
                      button("Archive", () => act("archive"))}
                  {!sample &&
                    !song.published &&
                    !song.submissions.length &&
                    button("Delete draft", () => act("delete"))}
                </>
              )}
            </div>
            {screen === "detail" && (
              <>
                <Versions
                  id={song.id}
                  local={demo?.links}
                  change={changeLinks}
                />
                {(sample || !!song.published) && (
                  <Report
                    kind="song"
                    target={
                      demo?.fixture !== undefined
                        ? "sample-0" + (demo.fixture ? "-" + demo.fixture : "")
                        : song.id
                    }
                    label={d.title || "Untitled song"}
                    sample={sample}
                  />
                )}
                {song.submissions
                  .filter((item) =>
                    ["changes_requested", "rejected"].includes(item.state),
                  )
                  .map((item) => (
                    <Link
                      className="lineCC"
                      key={item.id}
                      href={"/account/cases?music=" + item.id}
                    >
                      Appeal release decision · v{item.revision} ›
                    </Link>
                  ))}
                <Link className="lineCC" href="/account/cases">
                  Reports and appeals ›
                </Link>
              </>
            )}
          </>
        )
      )}
      {error && <p role="alert">{error}</p>}
      {id && (
        <Link className="lineCC" href={root}>
          My music ›
        </Link>
      )}
    </div>
  );
}
