import { Loading } from "../../components/loading";
import { useEffect, useState } from "react";
import { request, AccountError } from "../../services/account";
import { channels, consentURL, channel, type Grant } from "./model";
import { ProviderProof } from "./provider-proof";
import { useProviderAccess } from "./use-provider-access";

const path = "me/connections";
const youtube = path + "/youtube";

export function YouTube() {
  const [proof, requireProof] = useState(false);
  const [channelId, enterChannel] = useState("");
  const [list, set] = useState<Grant[]>();
  const [busy, wait] = useState(true);
  const [error, warn] = useState("");
  const [remove, confirm] = useState("");
  const [url, authorize] = useState("");
  const [refresh, reload] = useState(0);
  const { connect, checking } = useProviderAccess(false, refresh);
  useEffect(() => {
    let current = true;
    wait(true);
    request(path)
      .then((data) => {
        if (current) set(channels.parse(data));
      })
      .catch(() => {
        if (current) warn("YouTube account access is unavailable.");
      })
      .finally(() => {
        if (current) wait(false);
      });
    return () => {
      current = false;
    };
  }, [refresh]);
  function reset() {
    authorize("");
    warn("");
    confirm("");
    set(undefined);
    wait(true);
    reload((n) => n + 1);
  }
  function watchReturn() {
    // The provider callback returns JSON in its own tab. Re-read grants
    // on focus without reading that tab or treating consent as success.
    window.addEventListener("focus", reset, { once: true });
  }
  useEffect(() => () => window.removeEventListener("focus", reset), [url]);
  async function change(
    action: "connect" | "disconnect" | "primary",
    id: string,
  ) {
    if (action !== "disconnect" && !connect) return;
    wait(true);
    warn("");
    authorize("");
    try {
      if (action === "connect") {
        authorize(
          consentURL(
            await request(youtube, "POST", id ? { channel_id: id } : {}),
          ),
        );
      } else {
        await request(
          youtube + (action === "primary" ? "/primary" : ""),
          action === "primary" ? "POST" : "DELETE",
          { connection_id: id },
        );
        reset();
      }
    } catch (e) {
      if (e instanceof AccountError && e.status === 403) {
        requireProof(true);
        return;
      }
      warn(
        e instanceof AccountError && [401, 403].includes(e.status)
          ? "Sign in again with a fresh session to manage YouTube access."
          : "Could not update YouTube access. Refresh your connections and try again.",
      );
    } finally {
      wait(false);
    }
  }
  return (
    <>
      {connect ? (
        <p>
          Connect a channel for read access. This is separate from Google
          sign-in and song links.
        </p>
      ) : (
        !checking && (
          <p>
            Channel connections are unavailable. You can still paste a YouTube
            URL in your song's platform versions.
          </p>
        )
      )}
      {list?.map((g) => (
        <div className="channelCC" key={g.id}>
          <strong>{g.external_id}</strong>
          <p>
            <span
              className={"grantCC" + (g.state === "connected" ? " ok" : "")}
            >
              {g.state === "connected" ? "Connected" : "Expired"}
            </span>
            {g.primary_account ? " · Primary" : ""}
          </p>
          {remove === g.id ? (
            <>
              <p>
                Disconnect this channel? Song links stay in your library.
                Imports and statistics will be unavailable.
              </p>
              <div className="choicesCC">
                <button
                  className="dashButton blackCC"
                  disabled={busy}
                  onClick={() => change("disconnect", g.id)}
                >
                  Confirm disconnect
                </button>
                <button
                  className="dashButton"
                  disabled={busy}
                  onClick={() => confirm("")}
                >
                  Cancel
                </button>
              </div>
            </>
          ) : (
            <div className="choicesCC">
              {connect &&
                (g.state === "expired" ? (
                  <button
                    className="dashButton blackCC"
                    disabled={busy}
                    onClick={() => change("connect", g.external_id)}
                  >
                    Reconnect
                  </button>
                ) : (
                  !g.primary_account && (
                    <button
                      className="dashButton"
                      disabled={busy}
                      onClick={() => change("primary", g.id)}
                    >
                      Make primary
                    </button>
                  )
                ))}
              <button
                className="dashButton"
                disabled={busy}
                onClick={() => confirm(g.id)}
              >
                Disconnect
              </button>
            </div>
          )}
        </div>
      ))}
      {connect && list && list.length < 3 && !url && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            change("connect", channelId);
          }}
        >
          <label>
            YouTube channel ID
            <input
              disabled={busy}
              value={channelId}
              onChange={(e) => enterChannel(e.target.value)}
              name="channel"
              pattern={channel.source}
              placeholder="UC…"
            />
          </label>
          <small>
            Required if your Google account manages multiple channels.
          </small>
          <button className="dashButton blackCC" disabled={busy}>
            Connect YouTube
          </button>
        </form>
      )}
      {connect && url && (
        <>
          <a
            target="_blank"
            rel="noopener noreferrer"
            href={url}
            onClick={watchReturn}
            className="dashButton blackCC"
          >
            Continue with Google ↗
          </a>
          <p>
            Complete consent in the new tab. Return here to check your channel.
            Refresh connections if the result has not appeared.
          </p>
        </>
      )}
      {busy && <Loading label="Checking YouTube access…" />}
      {proof && (
        <ProviderProof
          verified={() => {
            requireProof(false);
            reset();
          }}
        />
      )}
      {error && <p role="alert">{error}</p>}
      <button className="dashButton" disabled={busy} onClick={reset}>
        Refresh connections
      </button>
    </>
  );
}
