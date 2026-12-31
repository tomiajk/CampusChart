import { useState, type FormEvent } from "react";
import { AccountError, challenge, request } from "../../services/account";

// A denied profile read is ambiguous. Only an explicit owner request plus
// fresh authentication can ask the API to reverse a pending deletion.
export function Lifecycle({
  restore = false,
  artist,
}: {
  restore?: boolean;
  artist?: "deactivate" | "reactivate";
}) {
  const [open, show] = useState(false);
  const [ticket, issue] = useState("");
  const [busy, wait] = useState(false);
  const [error, warn] = useState("");
  const deleting = !restore && !artist;
  const title =
    artist === "deactivate"
      ? "Deactivate artist profile"
      : artist === "reactivate"
        ? "Reactivate artist profile"
        : restore
          ? "Restore account"
          : "Delete account";
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const fields = new FormData(event.currentTarget);
    if (deleting && fields.get("confirmation") !== "DELETE") return;
    wait(true);
    warn("");
    try {
      if (!ticket) {
        issue(
          challenge.parse(
            await request("auth/challenges", "POST", { purpose: "reauth" }),
          ).challenge_id,
        );
        return;
      }
      const proof = await request("auth/verify", "POST", {
        purpose: "reauth",
        challenge_id: ticket,
        code: fields.get("code"),
        ...(fields.get("factor") ? { factor: fields.get("factor") } : {}),
      });
      if (proof !== null) throw Error();
      issue("");
      if (artist) {
        const result =
          artist === "deactivate"
            ? await request("me/profiles/artist", "DELETE")
            : await request("me/profiles/artist/reactivate", "POST");
        if (result !== null) throw Error();
        window.location.replace("/account");
      } else if (restore) {
        if ((await request("me/restore", "POST")) !== null) throw Error();
        window.location.replace("/account");
      } else {
        if ((await request("me", "DELETE")) !== null) throw Error();
        window.location.replace("/sign-in");
      }
    } catch (e) {
      warn(
        e instanceof AccountError && e.status === 429
          ? e.message
          : artist
            ? e instanceof AccountError &&
              e.status === 409 &&
              artist === "reactivate"
              ? "Reactivation requires 30 days of inactivity and an active institution."
              : "Could not change your artist profile. Check your codes and try again."
            : restore
              ? "Could not restore this account. Check your proof and whether the 30-day window is still open."
              : "Could not confirm deletion. Check your codes or sign in again to verify account status.",
      );
    } finally {
      wait(false);
    }
  }
  if (!open)
    return (
      <button
        className={restore ? "dashButton" : "lineCC dangerCC"}
        onClick={() => show(true)}
      >
        {restore ? "Requested deletion? Restore account" : title}
      </button>
    );
  return (
    <form method="post" className="joinForm" onSubmit={submit}>
      <h2>{title}</h2>
      <p>
        {artist === "deactivate"
          ? "Your artist profile will be hidden and published songs archived. Connected platforms will be disconnected. You can still use your fan account. Reactivation is available after 30 days."
          : artist === "reactivate"
            ? "Reactivation requires an active institution. Archived releases stay archived."
            : restore
              ? "Only accounts pending deletion can be restored within 30 days. Verify your identity to cancel deletion."
              : "Your profile will be hidden and sessions revoked. Sign in again and restore within 30 days to cancel. After that your account is permanently deleted. Historical rankings remain anonymous."}
      </p>
      <fieldset disabled={busy}>
        {deleting && (
          <label>
            Type DELETE to confirm
            <input
              required
              name="confirmation"
              pattern="DELETE"
              autoComplete="off"
              readOnly={!!ticket}
            />
          </label>
        )}
        {ticket && (
          <>
            <label>
              Email verification code
              <input
                required
                name="code"
                autoComplete="one-time-code"
                inputMode="numeric"
                pattern="[0-9]{6}"
                maxLength={6}
              />
            </label>
            <label>
              Authenticator or backup code (if enabled)
              <input name="factor" autoComplete="off" maxLength={100} />
            </label>
          </>
        )}
        <button className="primary">
          {ticket ? title : "Send verification code"}
        </button>
        <button
          type="button"
          className="textButton"
          onClick={() => {
            show(false);
            issue("");
            warn("");
          }}
        >
          Cancel
        </button>
      </fieldset>
      {error && <p role="alert">{error}</p>}
    </form>
  );
}
