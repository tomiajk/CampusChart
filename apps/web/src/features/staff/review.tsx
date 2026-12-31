import { useState } from "react";
import {
  actions,
  appealOf,
  labels,
  needsApproval,
  timed,
  transitions,
  when,
  words,
  type Action,
  type Case,
  type Command,
} from "./model";

export function Review({
  item,
  save,
  busy,
  sample,
}: {
  item: Case;
  save: (cmd: Command) => void;
  busy: boolean;
  sample: boolean;
}) {
  const [choice, select] = useState<Action | "">("");
  const [hours, duration] = useState(24);
  const options = actions(item);
  const command = choice
    ? {
        action: choice,
        version: item.version,
        hours: timed(choice) ? hours : 0,
        reason: "",
      }
    : null;
  const appeal = appealOf(item);
  return (
    <div className="staffColumns">
      <div>
        <section className="staffPanel">
          <small>Case · {item.id}</small>
          <h2>
            {words(item.category)} · {words(item.kind)}
          </h2>
          <p>
            {item.target} · Revision {item.revision}
          </p>
          <span className="grantCC">
            {words(item.state)}
            {item.assigned_to_me ? " · Assigned to you" : ""}
          </span>
          <p>
            Due {when(item.due)} · Version {item.version}
          </p>
          {item.reports?.map((report, i) => (
            <div className="staffNote" key={i}>
              <h3>Report {i + 1}</h3>
              <p>{report.explanation}</p>
              {report.rights && (
                <>
                  <h3>Ownership claim</h3>
                  <p>Authority · {report.rights.authority}</p>
                  <p>Work · {report.rights.work}</p>
                  <p>Basis · {report.rights.basis}</p>
                  <p>Requested resolution · {report.rights.remedy}</p>
                  <small>
                    {report.rights.declaration
                      ? "Declaration received"
                      : "Declaration missing"}
                  </small>
                </>
              )}
              {report.contact && <p>Private contact · {report.contact}</p>}
              {report.reference && (
                <p>Private reference · {report.reference}</p>
              )}
            </div>
          ))}
          {item.responses?.map((response, i) => (
            <div className="staffNote" key={i}>
              <h3>Reply · {when(response.at)}</h3>
              <p>{response.explanation}</p>
              {response.reference && (
                <p>Private reference · {response.reference}</p>
              )}
            </div>
          ))}
        </section>
        {Boolean(item.decisions?.length) && (
          <section className="staffPanel">
            <h2>Decision history</h2>
            {item.decisions?.map((d, i) => (
              <div className="staffNote" key={i}>
                <strong>
                  {words(d.action)}
                  {d.hours ? " · " + d.hours + " hours" : ""}
                </strong>
                <p>{d.issued ? when(d.issued) : "Proposed · Not issued"}</p>
                {d.appeal && (
                  <>
                    <h3>Appeal statement</h3>
                    <p>{d.appeal}</p>
                  </>
                )}
                {d.reference && <p>Private reference · {d.reference}</p>}
              </div>
            ))}
          </section>
        )}
      </div>
      <div>
        <section className="staffPanel caseBox">
          <h2>{appeal ? "Appeal review" : "Case review"}</h2>
          {item.state === "pending_approval" && (
            <p>
              Review the proposed action and duration. Approval requires a
              different authorized reviewer.
            </p>
          )}
          {appeal && (
            <p>
              Review independently. Existing restrictions remain in place during
              the appeal.
            </p>
          )}
          {options.length ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const reason = String(
                  new FormData(e.currentTarget).get("reason") ?? "",
                ).trim();
                if (command && reason && !busy) save({ ...command, reason });
              }}
            >
              <label>
                Review action
                <select
                  disabled={busy}
                  required
                  value={choice}
                  onChange={(e) => {
                    select(e.target.value as Action);
                    duration(24);
                  }}
                >
                  <option value="">Choose an action</option>
                  {options.map((a) => (
                    <option value={a} key={a}>
                      {labels[a]}
                    </option>
                  ))}
                </select>
              </label>
              {choice && timed(choice) && (
                <label>
                  Duration
                  <select
                    disabled={busy}
                    value={hours}
                    onChange={(e) => duration(Number(e.target.value))}
                  >
                    <option value={24}>24 hours</option>
                    <option value={168}>7 days</option>
                    <option value={720}>30 days</option>
                  </select>
                </label>
              )}
              {choice === "request_info" && (
                <p>
                  Participants have seven days to reply. Your reason stays
                  private.
                </p>
              )}
              {command && needsApproval(item, command) && (
                <p>
                  This proposal requires independent approval before it takes
                  effect.
                </p>
              )}
              {choice === "hold" &&
                command &&
                !needsApproval(item, command) && (
                  <p>This emergency hold takes effect immediately.</p>
                )}
              <label>
                Private reason
                <textarea
                  name="reason"
                  required
                  maxLength={1000}
                  rows={4}
                  disabled={busy}
                  onInput={(e) =>
                    e.currentTarget.setCustomValidity(
                      e.currentTarget.value.trim() ? "" : "Enter a reason.",
                    )
                  }
                />
              </label>
              <small>
                {sample
                  ? "Use fictional details. Preview reasons are discarded."
                  : "Use a concise audit reason. Omit personal contact details."}
              </small>
              {choice && !transitions.includes(choice) && (
                <label className="caseCheck" key={choice + hours}>
                  <input type="checkbox" required disabled={busy} />I have
                  reviewed the evidence and confirm this action.
                </label>
              )}
              <button className="caseSubmit" disabled={busy || !choice}>
                {busy
                  ? "Saving…"
                  : command && needsApproval(item, command)
                    ? "Submit proposal"
                    : "Save review"}
              </button>
            </form>
          ) : (
            <p>
              No actions are available for this case under your current
              assignment.
            </p>
          )}
        </section>
        <section className="staffPanel">
          <h2>Case history</h2>
          {item.history?.map((event, i) => (
            <div className="staffNote" key={i}>
              <strong>{words(event.state)}</strong>
              <small>{when(event.at)}</small>
              {event.reason && <p>{event.reason}</p>}
            </div>
          ))}
        </section>
      </div>
    </div>
  );
}
