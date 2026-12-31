"use client";
import { useState, useEffect, type FormEvent } from "react";
import { z } from "zod";
import { request, AccountError } from "../../services/account";
import { StaffNav } from "./nav";
import { Session } from "./session";
import { Reference } from "./grants";
import { CampusPicker } from "../account/setup";
import type { School } from "../account/model";

const queue = z.object({
  items: z.array(z.object({ name: z.string(), state: z.string() })),
  next_cursor: z.string(),
});
const path = "admin/institutions";
export function Institutions({ connected }: { connected: boolean }) {
  const [data, set] = useState<z.infer<typeof queue>>();
  const [school, choose] = useState<School | null>(null);
  const [selected, select] = useState({ name: "", state: "" });
  const [message, say] = useState("");
  const [busy, wait] = useState(false);
  const [denied, lock] = useState(false);
  async function load(cursor = "") {
    try {
      const value = queue.parse(
        await request(path + "?cursor=" + encodeURIComponent(cursor)),
      );
      set(value);
      lock(false);
    } catch (e) {
      set(undefined);
      lock(e instanceof AccountError && [401, 403].includes(e.status));
      say("Could not load institution requests. Check your staff permissions.");
    }
  }
  useEffect(() => {
    if (connected) void load();
  }, [connected]);
  async function submit(e: FormEvent<HTMLFormElement>, retiring = false) {
    e.preventDefault();
    if (busy) return;
    const form = e.currentTarget;
    const fields = new FormData(form);
    const text = (key: string) => String(fields.get(key) ?? "").trim();
    const list = (key: string) =>
      text(key)
        .split(",")
        .map((x) => x.trim())
        .filter(Boolean);
    if (
      retiring &&
      (!school ||
        !window.confirm("Retire " + school.name + " from the directory?"))
    )
      return;
    wait(true);
    say("");
    try {
      const department = text("department"),
        faculty = text("faculty");
      if (!!department !== !!faculty) {
        say("Enter both faculty and department or leave both blank.");
        return;
      }
      await request(
        retiring ? path + "/" + school?.id : path,
        retiring ? "DELETE" : "POST",
        retiring
          ? undefined
          : {
              name: text("name"),
              state: text("state"),
              initials: text("initials"),
              kind: text("kind"),
              aliases: list("aliases"),
              domains: list("domains"),
              departments: department ? [{ faculty, name: department }] : [],
            },
        undefined,
        text("reference"),
      );
      form.reset();
      if (retiring) choose(null);
      else select({ name: "", state: "" });
      say(retiring ? "Institution retired." : "Institution registered.");
      await load();
    } catch (error) {
      if (error instanceof AccountError && [401, 403].includes(error.status)) {
        set(undefined);
        lock(true);
      }
      say(
        error instanceof AccountError && error.status === 409
          ? "Institution already exists. Check the directory."
          : "Could not save the change. Check the details and verify your staff session.",
      );
    } finally {
      wait(false);
    }
  }
  return (
    <article className="personal staffCC adminCC">
      <StaffNav active="Institutions" />
      <h1>Institution administration</h1>
      {!connected && <p>Connect to the API to manage institutions.</p>}
      <p role="status">{message}</p>
      {denied && <Session />}
      {data && (
        <>
          <div className="staffTools">
            <button
              className="dashButton"
              onClick={async () => {
                try {
                  await request("staff/session", "DELETE");
                  window.location.reload();
                } catch {
                  say("Could not end the staff session.");
                }
              }}
            >
              End staff session
            </button>
          </div>
          <div className="staffColumns">
            <section className="staffPanel">
              <h2>Missing institutions</h2>
              <p>
                Check recognition and existing listings before registering a
                Nigerian institution.
              </p>
              {!data.items.length && <p>No outstanding suggestions.</p>}
              {data.items.map((item) => (
                <button
                  key={JSON.stringify(item)}
                  className="lineCC"
                  disabled={busy}
                  onClick={() => select(item)}
                >
                  {item.name} · {item.state}
                </button>
              ))}
              {data.next_cursor && (
                <button onClick={() => load(data.next_cursor)}>
                  Next requests
                </button>
              )}
              <button onClick={() => load()}>Refresh requests</button>
              <form className="caseBox" onSubmit={(e) => submit(e, true)}>
                <h2>Retire an institution</h2>
                <CampusPicker sample={false} value={school} choose={choose} />
                <Reference />
                <button className="caseSubmit" disabled={busy || !school}>
                  Retire institution
                </button>
              </form>
            </section>
            <section className="staffPanel">
              <form
                className="caseBox"
                key={JSON.stringify(selected)}
                onSubmit={submit}
              >
                <h2>Register an institution</h2>
                <label>
                  Institution name
                  <input
                    required
                    name="name"
                    maxLength={180}
                    defaultValue={selected.name}
                  />
                </label>
                <label>
                  State
                  <input
                    required
                    name="state"
                    maxLength={180}
                    defaultValue={selected.state}
                  />
                </label>
                <label>
                  Initials
                  <input required name="initials" maxLength={180} />
                </label>
                <label>
                  Institution type
                  <select name="kind">
                    {[
                      "university",
                      "polytechnic",
                      "college_of_education",
                      "monotechnic",
                      "open_distance",
                      "specialized",
                    ].map((kind) => (
                      <option key={kind} value={kind}>
                        {kind.replaceAll("_", " ")}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Aliases (comma separated)
                  <input name="aliases" />
                </label>
                <label>
                  Approved domains (comma separated)
                  <input name="domains" />
                </label>
                <label>
                  Faculty (optional)
                  <input name="faculty" maxLength={180} />
                </label>
                <label>
                  Department (optional)
                  <input name="department" maxLength={180} />
                </label>
                <Reference />
                <label>
                  <input type="checkbox" required /> Recognition and details
                  verified
                </label>
                <button className="caseSubmit" disabled={busy}>
                  Register institution
                </button>
              </form>
            </section>
          </div>
        </>
      )}
    </article>
  );
}
