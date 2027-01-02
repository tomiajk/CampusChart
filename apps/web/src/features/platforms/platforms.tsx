import Link from "next/link";
import { useState } from "react";
import { Bar } from "../account/dashboard";
import type { Account } from "../account/model";
import { getDemo, saveDemo } from "../account/demo";
import { request, toAccount, AccountError } from "../../services/account";
import { initial, platforms, profileURL } from "./model";
import { YouTube } from "./youtube";

const song = "/account/studio/new";
export function Platforms({
  profile,
  sample,
}: {
  profile: Account;
  sample: boolean;
}) {
  const [owner, set] = useState(profile);
  const [busy, wait] = useState(false);
  const [message, say] = useState("");
  const [editing, edit] = useState("");
  if (profile.role !== "artist")
    return (
      <>
        <Bar title="Connect platforms" />
        <p>Only artist profiles can manage music platforms.</p>
      </>
    );

  function savePreview(changes: Partial<Account>) {
    const saved = getDemo();
    if (!saved?.active || saved.role !== "artist" || saved.name !== owner.name)
      throw Error();
    const next = { ...saved, ...changes };
    saveDemo(next);
    set(next);
  }

  async function saveLink(key: string, raw?: string) {
    const links = { ...owner.streaming };
    if (raw !== undefined) {
      const url = profileURL(key, raw.trim());
      if (!url) {
        say("Enter a public HTTPS artist profile URL for this platform.");
        return;
      }
      links[key] = url;
    } else delete links[key];
    wait(true);
    try {
      if (sample) savePreview({ streaming: links });
      else {
        // M06 replaces the complete map. The owner version protects concurrent edits.
        set(
          toAccount(
            await request("me/profiles/artist", "PATCH", {
              version: owner.version,
              details: { streaming_links: links },
            }),
          ),
        );
      }
      edit("");
      say(raw ? "Profile link saved." : "Profile link removed.");
    } catch (e) {
      say(
        e instanceof AccountError && e.status === 409
          ? "Profile changed. Reload before editing links."
          : "Could not update this profile link. Reload and try again.",
      );
    } finally {
      wait(false);
    }
  }
  return (
    <div className="narrowCC platformsCC">
      <Bar title="Connect platforms" />
      {sample && <small>Artist demo · Sample data · No live connections</small>}
      <h1>Artist accounts</h1>
      <p>
        <a href="#profile-links">Link an artist profile</a> with its public URL,
        or <Link href="/account/studio">choose a song in Studio</Link> to add a
        recording. Neither requires account access or earns chart points.
      </p>
      {platforms.map(([key, name, icon]) => (
        <section className={"providerCC " + key} key={key}>
          <h2>
            <b aria-hidden>{icon}</b>
            {name}
          </h2>
          {sample && (key === "youtube" || key === "soundcloud") ? (
            <Preview
              provider={key === "youtube" ? "YouTube" : "SoundCloud"}
              owner={owner}
              save={savePreview}
            />
          ) : key === "youtube" ? (
            <YouTube />
          ) : (
            <>
              <span className="grantCC">Link only</span>
              <p>
                {key === "spotify" || key === "apple"
                  ? "Track links only. No play or like counts."
                  : "Account access is unavailable. Paste a track link instead."}
              </p>
              <Link className="dashButton" href="/account/studio">
                Choose a song to link
              </Link>
            </>
          )}
        </section>
      ))}
      <Link className="dashButton blackCC" href={song}>
        Add song
      </Link>
      <Link className="lineCC" href="/account/studio">
        <span>
          Platform versions
          <small>Choose a song to link recordings or check ownership</small>
        </span>
        ›
      </Link>
      <h2 id="profile-links" tabIndex={-1}>
        Public profile links
      </h2>
      <p>
        These links do not verify ownership.{" "}
        {sample
          ? "Saved on this device."
          : owner.privacy?.streaming_links === false
            ? "Your privacy settings hide these links."
            : "Links can appear on your public profile."}
      </p>
      {platforms.map(([key, name, , example]) => {
        const url = owner.streaming?.[key];
        return (
          <div key={key}>
            <button
              className="lineCC"
              disabled={busy}
              aria-expanded={editing === key}
              onClick={() => {
                edit(editing === key ? "" : key);
                say("");
              }}
            >
              {name}
              <small>{url ? "Manage" : "＋ Link"}</small>
            </button>
            {editing === key && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  saveLink(
                    key,
                    String(new FormData(e.currentTarget).get("url")),
                  );
                }}
              >
                <label>
                  Artist profile URL
                  <input
                    required
                    type="url"
                    name="url"
                    maxLength={2048}
                    defaultValue={url}
                    placeholder={"https://" + example}
                  />
                </label>
                <div className="choicesCC">
                  <button className="dashButton blackCC" disabled={busy}>
                    Save link
                  </button>
                  {url && (
                    <button
                      className="dashButton"
                      type="button"
                      disabled={busy}
                      onClick={() => saveLink(key)}
                    >
                      Remove link
                    </button>
                  )}
                </div>
              </form>
            )}
            {editing === key && message && <p role="alert">{message}</p>}
          </div>
        );
      })}
      {!editing && message && <p role="status">{message}</p>}
      <Link href="/account/settings" className="lineCC">
        Account settings ›
      </Link>
    </div>
  );
}

function Preview({
  provider,
  owner,
  save,
}: {
  provider: keyof typeof initial;
  owner: Account;
  save: (changes: Partial<Account>) => void;
}) {
  const [action, choose] = useState("");
  const states = { ...initial, ...owner.connections };
  const state = owner.connections?.[provider] ?? initial[provider];
  const active = state === "Connected";
  const expired = state === "Expired";
  function update(value: "Connected" | "Expired" | "Disconnected") {
    try {
      save({ connections: { ...states, [provider]: value } });
      choose("");
    } catch {
      choose("error");
    }
  }
  return (
    <>
      <span className={"grantCC" + (active ? " ok" : "")}>
        {active || expired ? state + " · " + owner.name : "Not connected"}
      </span>
      <p>
        {provider === "YouTube"
          ? "Channel, videos, views, visible likes and comments."
          : "Profile, tracks, plays, likes and reposts."}
      </p>
      {action === "deny" && (
        <p role="status">
          Permission denied. No access granted. Retry or paste a song link.
        </p>
      )}
      {action === "error" && (
        <p role="alert">Profile changed. Reload to continue.</p>
      )}
      {action === "connect" || action === "disconnect" ? (
        <>
          {action === "connect" ? (
            <>
              <p>
                Demo only · Simulate read access to {provider} for {owner.name}.
                No password or real access required.
              </p>
              <div className="choicesCC">
                <button
                  className="dashButton blackCC"
                  onClick={() => update("Connected")}
                >
                  Simulate approval
                </button>
                <button className="dashButton" onClick={() => choose("deny")}>
                  Simulate denial
                </button>
              </div>
            </>
          ) : (
            <>
              <h3>Disconnect {provider}?</h3>
              <p>
                Song links stay in your library. Account imports and statistics
                will be unavailable.
              </p>
              <button
                className="dashButton blackCC"
                onClick={() => update("Disconnected")}
              >
                Confirm disconnect
              </button>
            </>
          )}
          <button className="dashButton" onClick={() => choose("")}>
            Cancel
          </button>
        </>
      ) : (
        <div className="choicesCC">
          {!active && (
            <button
              className="dashButton blackCC"
              onClick={() => choose("connect")}
            >
              {expired ? "Reconnect" : "Connect"}
            </button>
          )}
          {(active || expired) && (
            <button className="dashButton" onClick={() => choose("disconnect")}>
              Disconnect
            </button>
          )}
          {active && (
            <button className="dashButton" onClick={() => update("Expired")}>
              Simulate expiry
            </button>
          )}
        </div>
      )}
    </>
  );
}
