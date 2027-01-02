"use client";
import { Loading } from "../../components/loading";
import { useEffect, useState, useRef, type FormEvent } from "react";
import Link from "next/link";
import { z } from "zod";
import { AccountError, request } from "../../services/account";
import { Portrait } from "../../components/portrait";
import { terms, complete, type Terms } from "../studio/model";
import { examples as demoTerms } from "../studio/preview";
import { StaffNav } from "./nav";
import { Reference } from "./grants";
import { reference } from "./access";
import { Session } from "./session";
import { words, when } from "./model";
import {
  examples,
  queue,
  detail,
  receipt,
  decision,
  type Detail,
  type Item,
} from "./submission-model";

const path = "staff/submissions";
function ReviewerArtist({ id }: { id: string }) {
  const [label, show] = useState("Checking artist identity…");
  useEffect(() => {
    let active = true;
    request("artists/" + id)
      .then((data) => {
        const artist = z
          .object({
            artist_id: z.literal(id),
            username: z.string(),
            artist_verified: z.boolean(),
          })
          .parse(data);
        if (active)
          show(
            artist.username +
              (artist.artist_verified
                ? " · Verified artist"
                : " · Artist not verified"),
          );
      })
      .catch(() => {
        if (active) show("Artist identity unavailable");
      });
    return () => {
      active = false;
    };
  }, [id]);
  return (
    <section className="staffPanel">
      <h3>Primary artist</h3>
      <p>{label}</p>
      <Link href={"/artists/" + id} target="_blank" rel="noopener noreferrer">
        Inspect public profile ↗
      </Link>
      <p>
        The badge confirms identity only. Check recording rights and artwork
        separately.
      </p>
    </section>
  );
}
function RecordInfo({ row, labels }: { row: Detail; labels: Terms }) {
  const s = row.submission,
    m = row.metadata;
  const names = (ids: number[] | undefined) =>
    ids
      ?.map((id) => labels.find((t) => t.id === id)?.name ?? "ID " + id)
      .join(", ");
  return (
    <section className="staffPanel">
      <small>
        {words(s.state)} · Revision {s.num} · Version {row.version}
      </small>
      <h2>{m.title}</h2>
      <p>Submission · {s.id}</p>
      <p>Song · {s.song}</p>
      <p>
        Submitted {when(s.submitted_at)} · Declaration {s.declaration}
      </p>
      <h3>Recording</h3>
      <p>
        {words(m.version_type ?? "")} · {m.explicit ? "Explicit" : "Clean"} ·{" "}
        {m.release_date}
      </p>
      <p>Genres · {names(m.genres)}</p>
      <p>Languages · {names(m.languages)}</p>
      {m.description && <p>{m.description}</p>}
      {Object.entries({
        ISRC: m.isrc,
        Seconds: m.duration_seconds,
        "Original date": m.original_date,
        "Related song": m.related_song_id,
        Label: m.label,
        Copyright: m.copyright_owner,
        Producers: m.producers?.join(", "),
        Songwriters: m.songwriters?.join(", "),
        Composer: m.composer,
      }).map(([k, v]) =>
        v ? (
          <p key={k}>
            {k} · {v}
          </p>
        ) : null,
      )}
      <h3>Artist credits</h3>
      <p>Primary · {row.artist}</p>
      {m.credits?.map((c, i) => (
        <p key={i}>
          {c.role} · {c.artist_id ?? c.name}
        </p>
      ))}
      <h3>Possible duplicates</h3>
      {row.possible_duplicates.length ? (
        <>
          <p>
            Compare these song IDs before deciding. A match alone does not
            establish duplication.
          </p>
          {row.possible_duplicates.map((id) => (
            <p key={id}>{id}</p>
          ))}
        </>
      ) : (
        <p>No matches reported.</p>
      )}
    </section>
  );
}

function Review({
  row,
  sample,
  labels,
  busy,
  save,
  fail,
}: {
  row: Detail;
  sample: boolean;
  labels: Terms;
  busy: boolean;
  save: (choice: string, body: object, ref: string) => void;
  fail: (e: unknown) => void;
}) {
  const [src, setSrc] = useState(""),
    [ready, inspect] = useState(false),
    [loading, load] = useState(false),
    [issue, warn] = useState(""),
    [choice, choose] = useState("");
  const controller = useRef<AbortController | null>(null);
  useEffect(
    () => () => {
      controller.current?.abort();
      if (src.startsWith("blob:")) URL.revokeObjectURL(src);
    },
    [src],
  );
  async function artwork(size: number) {
    warn("");
    inspect(false);
    if (sample) {
      setSrc("sample");
      inspect(true);
      return;
    }
    const signal = (controller.current = new AbortController()).signal;
    load(true);
    try {
      const response = await fetch(
        "/v1/" + path + "/" + row.submission.id + "/artwork?size=" + size,
        {
          credentials: "same-origin",
          mode: "same-origin",
          cache: "no-store",
          redirect: "error",
          signal: AbortSignal.any([signal, AbortSignal.timeout(12000)]),
        },
      );
      if ([401, 403].includes(response.status))
        throw new AccountError(response.status, "");
      if (
        !response.ok ||
        response.headers.get("content-type")?.split(";")[0] !== "image/jpeg"
      )
        throw Error();
      const image = await response.blob();
      if (!signal.aborted) setSrc(URL.createObjectURL(image));
    } catch (e) {
      if (!signal.aborted) {
        if (e instanceof AccountError) fail(e);
        else warn("Artwork unavailable. Retry inspection or request changes.");
      }
    } finally {
      load(false);
    }
  }
  function submit(e: FormEvent<HTMLFormElement>, start = false) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    const field = (k: string) => String(data.get(k) ?? "").trim();
    try {
      const action = start ? "start" : choice;
      const body = decision(
        row,
        action,
        field("reason"),
        field("publish_at"),
        ready,
      );
      warn("");
      save(action, body, reference.parse(field("reference")));
    } catch {
      warn(
        "Check the reference, review reason and artwork. Scheduled times must be in the next 180 days.",
      );
    }
  }
  const approve = ready && complete(row.metadata);
  return (
    <fieldset disabled={busy || loading}>
      <div className="staffColumns">
        <div>
          {!sample && <ReviewerArtist key={row.artist} id={row.artist} />}
          <RecordInfo row={row} labels={labels} />
        </div>
        <div>
          <section className="staffPanel">
            <h2>Artwork inspection</h2>
            {row.metadata.artwork_id ? (
              <>
                <p>Private cover · {row.metadata.artwork_id}</p>
                {src === "sample" ? (
                  <aside style={{ maxWidth: 320 }}>
                    <Portrait tile={row.submission.num - 1} />
                  </aside>
                ) : (
                  src && (
                    <img
                      key={src}
                      src={src}
                      alt={"Cover for " + row.metadata.title}
                      style={{ width: "100%", height: "auto" }}
                      onLoad={() => inspect(true)}
                      onError={() => {
                        inspect(false);
                        warn("Artwork could not be decoded.");
                      }}
                    />
                  )
                )}
                <div className="staffTools">
                  {[512, 1024].map((n) => (
                    <button
                      type="button"
                      className="dashButton"
                      key={n}
                      onClick={() => artwork(n)}
                    >
                      Inspect {n}px
                    </button>
                  ))}
                </div>
                {loading && <Loading label="Loading artwork…" />}
                {ready && <p>Cover loaded for inspection.</p>}
              </>
            ) : (
              <p>No artwork attached. Approval is unavailable.</p>
            )}
          </section>
          <section className="staffPanel">
            <h2>Release decision</h2>
            {issue && <p role="alert">{issue}</p>}
            {row.submission.state === "submitted" && (
              <form className="caseBox" onSubmit={(e) => submit(e, true)}>
                <Reference />
                <button className="caseSubmit">Start review</button>
              </form>
            )}
            <form className="caseBox" onSubmit={(e) => submit(e)}>
              <p>
                Inspect the cover and check all credits and possible matches
                before approving. The release date does not schedule
                publication.
              </p>
              <label>
                Decision
                <select
                  required
                  name="choice"
                  value={choice}
                  onChange={(e) => choose(e.target.value)}
                >
                  <option value="">Choose a decision</option>
                  <option value="changes_requested">Request changes</option>
                  <option value="rejected">Reject</option>
                  <option disabled={!approve} value="approve">
                    Approve and publish now
                  </option>
                  <option disabled={!approve} value="schedule">
                    Approve and schedule
                  </option>
                </select>
              </label>
              {choice === "schedule" && (
                <label>
                  Publish at (Lagos)
                  <input required type="datetime-local" name="publish_at" />
                  <small>
                    Within 180 days. Publication depends on the release worker.
                  </small>
                </label>
              )}
              {(choice === "changes_requested" || choice === "rejected") && (
                <label>
                  Reason for the artist
                  <textarea required name="reason" maxLength={2000} />
                </label>
              )}
              <Reference />
              <button
                className="caseSubmit"
                disabled={
                  !choice ||
                  (!approve && ["approve", "schedule"].includes(choice))
                }
              >
                Confirm decision
              </button>
            </form>
          </section>
        </div>
      </div>
    </fieldset>
  );
}

export function Submissions({ sample }: { sample: boolean }) {
  const [items, list] = useState<Item[]>([]),
    [selected, open] = useState<Detail>(),
    [labels, setLabels] = useState<Terms>([]),
    [busy, wait] = useState(true),
    [error, warn] = useState(""),
    [notice, say] = useState(""),
    [login, auth] = useState(false),
    [offset, page] = useState(0),
    [tick, refresh] = useState(0);
  const demo = useRef(examples());
  function fail(e: unknown) {
    open(undefined);
    list([]);
    say("");
    const code = e instanceof AccountError ? e.status : 0;
    auth(code === 401 || code === 403);
    warn(
      code === 409
        ? "Submission changed or no longer eligible. Refresh the queue and inspect the current revision."
        : code === 401 || code === 403
          ? "Fresh music review access is required. Check reviewer independence and scheduling permissions."
          : code === 404
            ? "Submission or review service unavailable."
            : "Request unconfirmed. Refresh the queue before retrying.",
    );
  }
  function reload(n = offset) {
    open(undefined);
    list([]);
    warn("");
    auth(false);
    wait(true);
    page(n);
    refresh((v) => v + 1);
  }
  useEffect(() => {
    let live = true;
    const read = sample
      ? Promise.resolve(
          demo.current.map((d) => ({ ...d.submission, version: d.version })),
        )
      : request(path + "?offset=" + offset);
    read
      .then((data) => {
        if (live) list(queue.parse(data));
      })
      .catch((e) => {
        if (live) fail(e);
      })
      .finally(() => {
        if (live) wait(false);
      });
    return () => {
      live = false;
    };
  }, [sample, offset, tick]);
  async function inspect(item: Item) {
    wait(true);
    say("");
    try {
      const raw = sample
        ? demo.current.find((r) => r.submission.id === item.id)
        : await request(path + "/" + item.id);
      const row = detail.parse(raw);
      if (
        row.submission.id !== item.id ||
        row.submission.song !== item.song ||
        row.version !== item.version ||
        row.submission.state !== item.state
      )
        throw new AccountError(409, "");
      setLabels(
        sample
          ? demoTerms
          : await request("music/terms")
              .then((v) => terms.parse(v))
              .catch(() => []),
      );
      open(row);
      list([]);
    } catch (e) {
      fail(e);
    } finally {
      wait(false);
    }
  }
  async function save(choice: string, body: object, ref: string) {
    if (!selected) return;
    const s = selected.submission,
      start = choice === "start";
    const state = start
      ? "in_review"
      : choice === "approve"
        ? "published"
        : choice === "schedule"
          ? "scheduled"
          : choice;
    wait(true);
    say("");
    try {
      const result = receipt.parse(
        sample
          ? {
              id: s.song,
              submission_id: s.id,
              version: selected.version + 1,
              state,
            }
          : await request(
              path + "/" + s.id + (start ? "/start" : "/decisions"),
              "POST",
              body,
              undefined,
              ref,
            ),
      );
      if (
        result.id !== s.song ||
        result.submission_id !== s.id ||
        result.version <= selected.version ||
        result.state !== state
      )
        throw Error();
      if (start) {
        const next: Detail = {
          ...selected,
          submission: { ...s, state: "in_review" },
          version: result.version,
        };
        if (sample)
          demo.current = demo.current.map((r) =>
            r.submission.id === s.id ? next : r,
          );
        open(next);
        say("Review started.");
        wait(false);
      } else {
        if (sample)
          demo.current = demo.current.filter((r) => r.submission.id !== s.id);
        say(selected.metadata.title + " · " + words(result.state));
        reload(0);
      }
    } catch (e) {
      fail(e);
      wait(false);
    }
  }
  return (
    <article className="personal staffCC adminCC">
      <small>
        {sample
          ? "Staff preview · Fictional submissions"
          : "Music review · Confidential"}
      </small>
      <h1>Music submissions</h1>
      <StaffNav active="Music submissions" />
      <div className="staffTools">
        <button
          disabled={busy}
          className="dashButton"
          onClick={() => {
            say("");
            reload();
          }}
        >
          {selected ? "Back to queue" : "Refresh queue"}
        </button>
        {sample ? (
          <button
            className="dashButton"
            onClick={() => window.location.reload()}
          >
            Reset preview
          </button>
        ) : (
          <button
            className="dashButton"
            disabled={busy}
            onClick={async () => {
              open(undefined);
              list([]);
              wait(true);
              try {
                await request("staff/session", "DELETE");
                window.location.replace("/account");
              } catch (e) {
                fail(e);
                wait(false);
              }
            }}
          >
            End staff session
          </button>
        )}
      </div>
      {error && <p role="alert">{error}</p>}
      {login && <Session />}
      {notice && <p role="status">{notice}</p>}
      {busy && <Loading label="Checking submissions…" />}
      {selected ? (
        <Review
          key={selected.submission.id}
          row={selected}
          labels={labels}
          busy={busy}
          sample={sample}
          save={save}
          fail={fail}
        />
      ) : (
        !error &&
        !busy && (
          <section className="staffPanel">
            <h2>Review queue</h2>
            <p>Oldest first · Page {offset / 50 + 1}</p>
            {!items.length && <p>No pending submissions on this page.</p>}
            {items.map((r, i) => (
              <div className="staffNote" key={r.id}>
                <span className="grantCC">{words(r.state)}</span>
                <h3>
                  {sample
                    ? demo.current[i].metadata.title
                    : "Submission " + (offset + i + 1)}
                </h3>
                <p>
                  {r.id} · Version {r.version}
                </p>
                <p>Song · {r.song}</p>
                <p>{when(r.submitted_at)}</p>
                <button className="dashButton" onClick={() => inspect(r)}>
                  Inspect submission
                </button>
              </div>
            ))}
            <div className="staffTools">
              {offset > 0 && (
                <button
                  className="dashButton"
                  onClick={() => reload(offset - 50)}
                >
                  Previous page
                </button>
              )}
              {items.length === 50 && (
                <button
                  className="dashButton"
                  onClick={() => reload(offset + 50)}
                >
                  Next page
                </button>
              )}
            </div>
          </section>
        )
      )}
    </article>
  );
}
