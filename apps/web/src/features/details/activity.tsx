"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Share2 } from "lucide-react";
import { request } from "../../services/account";

type Subject = { kind: "artist" | "song"; id: string };

// Activity never gates navigation, retries a write or asserts playback.
function record(event: object) {
  void request("me/activity", "POST", event).catch(() => {});
}

type Surface =
  | "search"
  | "explore"
  | "following"
  | "institution"
  | "charts"
  | "profile";
export function VisibleView({
  kind,
  id,
  surface,
}: Subject & { surface: Surface }) {
  const sent = useRef(false);
  useEffect(() => {
    function visible() {
      if (sent.current || document.visibilityState !== "visible") return;
      sent.current = true;
      record({ action: "view", type: kind, id, surface });
    }
    visible();
    document.addEventListener("visibilitychange", visible);
    return () => document.removeEventListener("visibilitychange", visible);
  }, [kind, id, surface]);
  return null;
}

export function ShareLink({
  kind,
  id,
  signedIn,
}: {
  kind: Subject["kind"] | "institution";
  id: string;
  signedIn: boolean;
}) {
  const [notice, setNotice] = useState("");
  const [busy, wait] = useState(false);
  const [format, size] = useState("square");
  const [style, theme] = useState("night");
  const endpoint = "share/" + kind + "/" + id;

  async function share(card: boolean) {
    if (busy) return;
    wait(true);
    setNotice("");
    try {
      if (card) {
        const response = await fetch(
          "/v1/" + endpoint + "/card?" + new URLSearchParams({ format, style }),
          {
            cache: "no-store",
            redirect: "error",
            signal: AbortSignal.timeout(15000),
          },
        );
        if (
          !response.ok ||
          response.headers.get("content-type") !== "image/png"
        )
          throw Error();
        const object = URL.createObjectURL(await response.blob());
        const link = document.createElement("a");
        link.href = object;
        link.download = "campuscharts-" + kind + "-" + format + ".png";
        link.click();
        setTimeout(() => URL.revokeObjectURL(object), 30000);
        setNotice("Card download started.");
      } else {
        const target = await request(endpoint);
        const expected =
          (kind === "institution" ? "/campuses/" : "/" + kind + "s/") + id;
        if (target?.path !== expected) throw Error();
        const url = new URL(target.path, window.location.origin).href;
        try {
          await navigator.clipboard.writeText(url);
          setNotice("Link copied.");
        } catch {
          setNotice("Copy this link: " + url);
          return;
        }
      }
      if (signedIn) record({ action: "share", type: kind, id });
    } catch {
      setNotice("Sharing is unavailable. Reload and try again.");
    } finally {
      wait(false);
    }
  }
  return (
    <div>
      <div className="actions">
        <button type="button" disabled={busy} onClick={() => share(false)}>
          <Share2 />
          Copy share link
        </button>
      </div>
      <details>
        <summary>Share card</summary>
        <fieldset disabled={busy} className="joinForm">
          <label>
            Card format
            <select value={format} onChange={(e) => size(e.target.value)}>
              <option value="square">Square · 1080 × 1080</option>
              <option value="story">Story · 1080 × 1920</option>
              <option value="portrait">Portrait · 1080 × 1350</option>
              <option value="wide">Wide · 1200 × 630</option>
            </select>
          </label>
          <label>
            Card style
            <select value={style} onChange={(e) => theme(e.target.value)}>
              <option value="night">Night</option>
              <option value="paper">Paper</option>
            </select>
          </label>
          <button type="button" onClick={() => share(true)}>
            Download PNG
          </button>
        </fieldset>
      </details>
      {notice && <p role="status">{notice}</p>}
    </div>
  );
}
export function Destination({
  song,
  linkId,
  url,
  children,
}: {
  song: string;
  linkId?: string;
  url: string;
  children: ReactNode;
}) {
  function opened() {
    if (linkId)
      record({ action: "outbound", type: "song", id: song, link_id: linkId });
  }
  return (
    <a
      className="related"
      target="_blank"
      rel="noopener noreferrer"
      href={url}
      onClick={opened}
      onAuxClick={(event) => {
        if (event.button === 1) opened();
      }}
    >
      {children}
    </a>
  );
}
