"use client";
import { Loading } from "../../components/loading";
import Link from "next/link";
import { ArrowLeft, Bell } from "lucide-react";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { AccountError, request } from "../../services/account";
import { saveDemo } from "../account/demo";
import { useOwner } from "./bell";
import { choices, inbox, prefs, prefsPath, topics, type Topic } from "./model";
import { initialize, deliver, example } from "./sample";
import type { z } from "zod";

export function Preferences({ sample }: { sample: boolean }) {
  const { owner, failed } = useOwner(sample);
  const [settings, set] = useState<z.infer<typeof prefs>>();
  const [busy, wait] = useState(false),
    [preview, show] = useState(false),
    [error, warn] = useState("");
  const router = useRouter();
  const role = owner?.role;
  useEffect(() => {
    if (!role || sample) return;
    let active = true;
    request(prefsPath)
      .then((data) => {
        if (active) set(prefs.parse(data));
      })
      .catch(() => {
        if (active) warn("Preferences are unavailable. Try again later.");
      });
    return () => {
      active = false;
    };
  }, [role, sample]);
  const saved = owner && "active" in owner ? owner : undefined;
  const alerts = saved ? (saved.alerts ?? {}) : settings?.inbox;
  if (failed) return <p role="alert">Account unavailable.</p>;
  if (!role) return <Loading label="Loading account…" overlay />;
  const options = choices(role, sample);
  async function toggle(key: string, value: boolean) {
    wait(true);
    warn("");
    try {
      if (sample) {
        const profile = initialize();
        if (!profile || profile.role !== role) throw Error();
        saveDemo({ ...profile, alerts: { ...profile.alerts, [key]: value } });
      } else if (settings) {
        set(
          prefs.parse(
            await request(prefsPath, "PATCH", {
              version: settings.version,
              inbox: { [key]: value },
            }),
          ),
        );
      }
    } catch (e) {
      if (e instanceof AccountError && e.status === 409) {
        warn(
          "Settings changed elsewhere. Check the latest choices and try again.",
        );
        set(undefined);
        try {
          set(prefs.parse(await request(prefsPath)));
        } catch {
          warn("Reload to get your current preferences.");
        }
      } else warn("Could not save this change. Please try again.");
    } finally {
      wait(false);
    }
  }
  function add(topic: Topic) {
    const current = initialize();
    if (!current || current.role !== role) return;
    const entry = example(current, current.role, topic);
    if (!entry || current.alerts?.[role + "." + topic] === false) {
      warn("This topic is no longer available.");
      return;
    }
    saveDemo(deliver(current, current.role, topic, entry));
    router.push(inbox);
  }
  function control(topic: Topic, channel: string) {
    const key = channel + "." + topic;
    return (
      <label className="pref" key={key}>
        <span>
          {!sample && topic === "charts" ? "Chart updates" : topics[topic][0]}
          <small>
            {!sample && topic === "charts"
              ? "New editions and chart activity"
              : topics[topic][1]}
          </small>
        </span>
        <input
          type="checkbox"
          role="switch"
          checked={alerts?.[key] ?? true}
          disabled={busy}
          onChange={(e) => toggle(key, e.target.checked)}
        />
      </label>
    );
  }
  const enabled = options.filter(
    (t) =>
      saved && alerts?.[role + "." + t] !== false && example(saved, role, t),
  );
  return (
    <div className="inbox alertPrefs">
      <div className="inboxHead">
        <Link href="/account/settings" aria-label="Account settings">
          <ArrowLeft />
        </Link>
        <h1>Notifications</h1>
        <Link href={inbox} aria-label="Open inbox">
          <Bell />
        </Link>
      </div>
      <h2>In-app alerts</h2>
      <p>
        Choose future notifications for your {role} profile. Existing messages
        stay in your inbox.
      </p>
      {alerts ? (
        <>
          {options.map((t) => control(t, role))}
          {!sample && (
            <>
              <h2>Account</h2>
              {control("account", "account")}
              <p>Security alerts stay on.</p>
            </>
          )}
          {sample && (
            <>
              <button
                className="dashButton"
                aria-expanded={preview}
                onClick={() => show(!preview)}
              >
                Preview sample alerts
              </button>
              {preview && (
                <div className="noticeList">
                  <h3>Preview alerts</h3>
                  <p>
                    Choose an enabled topic.
                    {role === "fan"
                      ? " Music alerts depend on who you follow."
                      : ""}
                  </p>
                  {enabled.length ? (
                    enabled.map((t) => (
                      <button className="lineCC" key={t} onClick={() => add(t)}>
                        {topics[t][0]} ›
                      </button>
                    ))
                  ) : (
                    <p>No matching topics enabled.</p>
                  )}
                </div>
              )}
              <p>
                Demo only · Saved in this browser. No push notifications or
                emails are sent.
              </p>
            </>
          )}
        </>
      ) : (
        !error && <Loading label="Loading preferences…" overlay />
      )}
      {error && <p role="alert">{error}</p>}
      <Link className="lineCC" href={inbox}>
        View notifications ›
      </Link>
    </div>
  );
}
