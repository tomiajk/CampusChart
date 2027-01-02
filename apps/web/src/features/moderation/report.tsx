"use client";
import { Flag, Scale } from "lucide-react";
import Link from "next/link";
import { useId, useRef, useState } from "react";
import { request } from "../../services/account";
import {
  type Kind,
  type Issue,
  options,
  issues,
  complaint,
  correction,
  receipt,
} from "./model";
import { history, record } from "./sample";
import { Statement, failure } from "./fields";

export function Report({
  kind,
  target,
  label,
  sample,
  recordings = [],
}: {
  kind: Kind;
  target: string;
  label: string;
  sample: boolean;
  recordings?: { id: string; provider: string; url: string }[];
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useId();
  const [issue, choose] = useState<Issue>(options(kind, false)[0]);
  const [guest, anonymous] = useState(false);
  const [pending, show] = useState("");
  const [busy, wait] = useState(false);
  const [error, warn] = useState("");
  const [opened, mount] = useState(false);
  const rights = issue === "rights";
  const short = correction(issue);
  function start(next: Issue) {
    choose(next);
    anonymous(false);
    warn("");
    mount(true);
    show(
      sample
        ? (history().find(
            (r) =>
              r.kind === kind &&
              r.target === target &&
              (next === "rights"
                ? r.category === "rights"
                : r.category !== "rights"),
          )?.id ?? "")
        : "",
    );
    dialog.current?.showModal();
  }
  async function submit(data: FormData) {
    if (busy) return;
    wait(true);
    warn("");
    try {
      const destination = guest
        ? location.origin + "/" + kind + "s/" + target
        : target;
      const recording =
        !guest && kind === "song" && (issue === "link" || rights)
          ? recordings.find((row) => row.id === data.get("recording"))
          : undefined;
      const body = complaint(
        data,
        recording ? "link" : kind,
        recording?.id ?? destination,
        issue,
        guest,
      );
      const result = sample
        ? record(kind, target, issue)
        : receipt.parse(
            await request(guest ? "reports/guest" : "reports", "POST", body),
          );
      show(result.id);
    } catch (e) {
      warn(failure(e));
    } finally {
      wait(false);
    }
  }
  return (
    <div className="reportLinks">
      <button onClick={() => start(options(kind, false)[0])}>
        <Flag size={16} aria-hidden />
        {kind === "artist"
          ? "Report artist"
          : kind === "song"
            ? "Report incorrect attribution"
            : "Report song link"}
      </button>
      <button onClick={() => start("rights")}><Scale size={16} aria-hidden /> Dispute ownership</button>
      <dialog
        className="caseBox"
        aria-labelledby={heading}
        ref={dialog}
        onCancel={(e) => {
          if (busy) e.preventDefault();
        }}
        onClose={() => mount(false)}
      >
        {opened && (
          <>
            <h2 id={heading}>
              {pending
                ? sample
                  ? "Report pending"
                  : "Report received"
                : rights
                  ? "Ownership dispute"
                  : short
                    ? "Report attribution"
                    : kind === "artist"
                      ? "Report artist"
                      : "Report song"}
            </h2>
            <p>{label}</p>
            {pending ? (
              <>
                <p>
                  {sample
                    ? "This demo report is saved on this device for review."
                    : guest
                      ? "Guest reports have no private status page."
                      : "Keep your receipt link to follow this report."}
                </p>
                <small>Receipt · {pending}</small>
                {!guest && (
                  <Link
                    onClick={() => dialog.current?.close()}
                    href={"/account/cases?report=" + pending}
                  >
                    View report status ›
                  </Link>
                )}
              </>
            ) : (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  submit(new FormData(e.currentTarget));
                }}
              >
                {!sample && kind !== "link" && (
                  <label className="caseCheck">
                    <input
                      type="checkbox"
                      checked={guest}
                      onChange={(e) => {
                        anonymous(e.target.checked);
                        choose(
                          e.target.checked &&
                            !options(kind, true).includes(issue)
                            ? "rights"
                            : issue,
                        );
                        warn("");
                      }}
                    />
                    Report as a guest (safety or rights only)
                  </label>
                )}
                <label>
                  Issue
                  <select
                    value={issue}
                    onChange={(e) => {
                      choose(e.target.value as Issue);
                      warn("");
                    }}
                  >
                    {options(kind, guest).map((k) => (
                      <option value={k} key={k}>
                        {issues[k]}
                      </option>
                    ))}
                  </select>
                </label>
                {!guest &&
                  recordings.length > 0 &&
                  (rights || issue === "link") && (
                    <label>
                      Platform version
                      <select name="recording" required defaultValue="">
                        <option value="">
                          {rights
                            ? "Choose the song or a version"
                            : "Choose a recording"}
                        </option>
                        {rights && <option value="song">Entire song</option>}
                        {recordings.map((row) => (
                          <option key={row.id} value={row.id}>
                            {row.provider} · {row.url}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                {rights && (
                  <>
                    <label>
                      Contact email
                      <input
                        name="contact"
                        type="email"
                        required
                        maxLength={254}
                      />
                    </label>
                    {[
                      ["authority", "Your authority to act"],
                      ["work", "Work you own or represent"],
                      ["basis", "Basis of your claim"],
                      ["remedy", "Requested resolution"],
                    ].map(([key, title]) => (
                      <label key={key}>
                        {title}
                        <input name={key} required maxLength={500} />
                      </label>
                    ))}
                    <label className="caseCheck">
                      <input required type="checkbox" name="declaration" />I am
                      authorized to make this claim and the information is
                      accurate.
                    </label>
                  </>
                )}
                <Statement
                  key={issue}
                  label={short ? "Suggested correction" : "Explanation"}
                  short={short}
                  sample={sample}
                />
                {error && <p role="alert">{error}</p>}
                {!sample && !guest && (
                  <Link href="/sign-in">Sign in if needed ›</Link>
                )}
                <button className="caseSubmit" disabled={busy}>
                  {rights ? "Submit dispute" : "Submit report"}
                </button>
              </form>
            )}
            <button disabled={busy} onClick={() => dialog.current?.close()}>
              {pending ? "Close" : "Cancel"}
            </button>
          </>
        )}
      </dialog>
    </div>
  );
}
