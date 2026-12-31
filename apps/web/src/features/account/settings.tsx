import { Membership } from "./membership";
import { Authenticator } from "./authenticator";
import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { z } from "zod";
import { uuid } from "../../lib/charts";
import { request, toAccount } from "../../services/account";
import { deletePreview, getDemo, saveDemo, newCode } from "./demo";
import { type Account, phoneNumber } from "./model";
import { Bar } from "./dashboard";
import { Lifecycle } from "./lifecycle";
import { preferencesForAccount, type Preferences } from "../discovery/private";

const sessions = z.array(
  z.object({
    id: uuid,
    device: z.string(),
    last_used: z.string(),
    current: z.boolean(),
  }),
);
function Devices() {
  const [rows, set] = useState<z.infer<typeof sessions>>();
  const [error, warn] = useState("");
  const [busy, wait] = useState(false);
  useEffect(() => {
    request("me/sessions")
      .then((v) => set(sessions.parse(v)))
      .catch(() => warn("Sessions unavailable."));
  }, []);
  async function revoke(id: string) {
    if (
      !window.confirm(
        id
          ? "Sign out this device?"
          : "Sign out all devices including this one?",
      )
    )
      return;
    wait(true);
    try {
      await request("me/sessions" + (id ? "/" + id : ""), "DELETE");
      if (id) set(rows?.filter((r) => r.id !== id));
      else window.location.replace("/sign-in");
    } catch {
      warn("Could not confirm sign-out.");
    } finally {
      wait(false);
    }
  }
  return (
    <>
      {rows?.map((r) => (
        <div key={r.id} className="lineCC">
          <span>
            {r.device}
            <small>{new Date(r.last_used).toLocaleString()}</small>
          </span>
          {r.current ? (
            "This device"
          ) : (
            <button disabled={busy} onClick={() => revoke(r.id)}>
              Sign out device
            </button>
          )}
        </div>
      ))}
      {rows && (
        <button
          disabled={busy}
          className="dashButton"
          onClick={() => revoke("")}
        >
          Sign out everywhere
        </button>
      )}
      {error && <p role="alert">{error}</p>}
    </>
  );
}
function Contacts() {
  const [saved, set] = useState(getDemo);
  const [target, change] = useState("");
  const [kind, pick] = useState("email");
  const [ticket, issue] = useState("");
  const [message, say] = useState("");
  if (!saved) return null;
  return (
    <form
      className="joinForm"
      onSubmit={(e) => {
        e.preventDefault();
        const value =
          kind === "email" ? target.trim().toLowerCase() : phoneNumber(target);
        if (kind === "phone" && !/^\+[1-9]\d{7,14}$/.test(value)) {
          say("Enter a valid phone number.");
          return;
        }
        if (!ticket) {
          issue(newCode());
          say("");
          return;
        }
        if (new FormData(e.currentTarget).get("code") !== ticket) {
          say("Check the sample code.");
          return;
        }
        const current = getDemo();
        if (!current?.active) return;
        const next = {
          ...current,
          [kind]: value,
          google: kind === "email" ? false : current.google,
        };
        saveDemo(next);
        set(next);
        issue("");
        change("");
        say("Saved.");
      }}
    >
      <p>Demo only · Use fictional details. No messages are sent.</p>
      <p>
        {saved.email} · {saved.google ? "Google connected" : "Email sign-in"} ·{" "}
        {saved.phone || "No recovery phone"}
      </p>
      <label>
        Change
        <select
          disabled={!!ticket}
          value={kind}
          onChange={(e) => {
            pick(e.target.value);
            change("");
          }}
        >
          <option value="email">Email</option>
          <option value="phone">Recovery phone</option>
        </select>
      </label>
      {saved.google && kind === "email" && (
        <small>Changing email disconnects the sample Google account.</small>
      )}
      <input
        aria-label={"New " + kind}
        required
        type={kind === "email" ? "email" : "tel"}
        value={target}
        readOnly={!!ticket}
        onChange={(e) => change(e.target.value)}
      />
      {ticket && (
        <label>
          Demo code · {ticket}
          <input name="code" required pattern="[0-9]{6}" />
        </label>
      )}
      <button>{ticket ? "Verify change" : "Get sample code"}</button>
      {ticket && (
        <button type="button" className="textButton" onClick={() => issue("")}>
          Cancel
        </button>
      )}
      <p role="status">{message}</p>
    </form>
  );
}
export function Settings({
  profile: p,
  sample,
  update,
  children,
  phone,
}: {
  profile: Account;
  sample: boolean;
  update: (value: Account) => void;
  children: ReactNode;
  phone: ReactNode;
}) {
  const [motion, reduce] = useState(false);
  const [pause, stop] = useState(false);
  const [picks, recommend] = useState(true);
  const [preferences, setPreferences] = useState<Preferences>();
  const [busy, wait] = useState(false);
  const [message, say] = useState("");
  const [error, warn] = useState("");
  useEffect(() => {
    reduce(document.documentElement.classList.contains("quietCC"));
    if (!sample) {
      let active = true;
      preferencesForAccount()
        .then((value) => {
          if (active) setPreferences(value);
        })
        .catch(() => {});
      return () => {
        active = false;
      };
    }
    try {
      recommend(localStorage.getItem("cc.picks") !== "off");
      stop(localStorage.getItem("cc.pause") === "yes");
    } catch {}
  }, [sample]);
  async function save(action: () => Promise<void>, text = "Saved.") {
    wait(true);
    say("");
    warn("");
    try {
      await action();
      say(text);
    } catch {
      warn("Change could not be saved. Reload settings and try again.");
    } finally {
      wait(false);
    }
  }
  function toggle(
    label: string,
    value: boolean,
    action: (checked: boolean) => Promise<void>,
  ) {
    return (
      <label className="lineCC" key={label}>
        {label}
        <input
          type="checkbox"
          checked={value}
          disabled={busy}
          onChange={(e) => {
            const checked = e.target.checked;
            save(() => action(checked));
          }}
        />
      </label>
    );
  }
  return (
    <div className="narrowCC settingsPage">
      <Bar title="Settings" />
      <h2>Account</h2>
      <div className="settingsGroup">
        <Link className="lineCC" href="/account/edit">
          <span>
            Edit profile<small>Photo, name, campus and bio</small>
          </span>
        </Link>
        <details>
          <summary>Sign-in & recovery</summary>
          {sample ? (
            <Contacts />
          ) : (
            <div className="joinForm">
              <Authenticator />
              <p>Add or change phone</p>
              {phone}
            </div>
          )}
        </details>
        <details>
          <summary>Active sessions</summary>
          {sample ? <p>This browser · Sample session</p> : <Devices />}
        </details>
        {!sample && <Membership profile={p} update={update} />}
        {p.role === "artist" && (
          <Link href="/account/verification/status" className="lineCC">
            Verification status
          </Link>
        )}

        {p.role === "artist" && (
          <Link href="/account/platforms" className="lineCC">
            Connected music platforms
          </Link>
        )}
      </div>
      <h2>Preferences</h2>
      <div className="settingsGroup">
        <details>
          <summary>Privacy</summary>
          <p>Your library and contact details stay private.</p>
          {p.role === "artist" &&
            (sample || p.privacy) &&
            Object.entries({
              biography: "Show artist bio",
              institution: "Show campus",
              medals: "Show artist medals",
            }).map(([key, label]) =>
              toggle(label, p.privacy?.[key] ?? true, async (value) => {
                if (sample) {
                  const saved = getDemo();
                  if (!saved?.active) throw Error();
                  const next = {
                    ...saved,
                    privacy: { ...saved.privacy, [key]: value },
                  };
                  saveDemo(next);
                  update(next);
                } else
                  update(
                    toAccount(
                      await request("me/profiles/artist", "PATCH", {
                        version: p.version,
                        privacy: { [key]: value },
                      }),
                    ),
                  );
              }),
            )}
          {!sample && preferences && (
            <>
              {toggle(
                "Personalized suggestions",
                preferences.recommendations,
                async (value) => {
                  setPreferences(
                    await preferencesForAccount({ recommendations: value }),
                  );
                },
              )}
              {toggle(
                "Pause recent views",
                !preferences.recent_views,
                async (value) => {
                  setPreferences(
                    await preferencesForAccount({ recent_views: !value }),
                  );
                },
              )}
              {toggle(
                "Pause music link history",
                !preferences.recent_opens,
                async (value) => {
                  setPreferences(
                    await preferencesForAccount({ recent_opens: !value }),
                  );
                },
              )}
              {toggle(
                "Pause recent searches",
                !preferences.search_history,
                async (value) => {
                  setPreferences(
                    await preferencesForAccount({ search_history: !value }),
                  );
                },
              )}
              <button
                className="dashButton"
                disabled={busy}
                onClick={() =>
                  save(async () => {
                    await request("me/searches", "DELETE");
                  }, "Recent searches cleared.")
                }
              >
                Clear recent searches
              </button>
            </>
          )}
          {sample && (
            <>
              {toggle("Personalized suggestions", picks, async (value) => {
                localStorage.setItem("cc.picks", value ? "on" : "off");
                recommend(value);
              })}
              {toggle("Pause recent searches", pause, async (value) => {
                localStorage.setItem("cc.pause", value ? "yes" : "no");
                stop(value);
              })}
              <button
                className="dashButton"
                onClick={() =>
                  save(
                    async () => sessionStorage.removeItem("cc.preview.recent"),
                    "Recent searches cleared.",
                  )
                }
              >
                Clear recent searches
              </button>
            </>
          )}
        </details>
        <Link href="/account/notifications" className="lineCC">
          Notifications
        </Link>
        <Link href="/account/notifications/preferences" className="lineCC">
          Notification preferences
        </Link>
        {toggle("Reduce motion", motion, async (value) => {
          localStorage.setItem("cc.reduce", String(value));
          document.documentElement.classList.toggle("quietCC", value);
          reduce(value);
        })}
      </div>
      <h2>Support and staff</h2>
      <div className="settingsGroup">
        {" "}
        <Link href="/staff/invitations" prefetch={false} className="lineCC">
          Accept staff invitation
        </Link>
        <Link href="/staff" prefetch={false} className="lineCC">
          {sample ? "Staff preview" : "Staff sign-in"}
        </Link>
        <Link href="/account/cases" className="lineCC">
          Reports and appeals
        </Link>
      </div>
      {!sample && (
        <div className="settingsGroup">
          {p.inactiveSince ? (
            <Lifecycle artist="reactivate" />
          ) : p.role === "artist" ? (
            <Lifecycle artist="deactivate" />
          ) : null}
          <Lifecycle />
        </div>
      )}
      {sample && (
        <>
          <h2>Demo account</h2>
          <div className="settingsGroup">
            <Link href="/sign-up" className="lineCC">
              Replay onboarding
            </Link>
            <button
              className="lineCC dangerCC"
              onClick={() => {
                if (
                  confirm(
                    "Delete both preview profiles and contact details? Browser library and searches will remain.",
                  )
                )
                  save(async () => {
                    deletePreview();
                    window.location.replace("/sign-up");
                  });
              }}
            >
              Delete demo account
            </button>
          </div>
        </>
      )}
      <p role="status">{message}</p>
      {error && <p role="alert">{error}</p>}
      {children}
    </div>
  );
}
