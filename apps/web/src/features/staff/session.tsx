import { useEffect, useState } from "react";
import { challenge, request } from "../../services/account";

export function Session({
  onVerified,
  preparation = false,
}: { onVerified?: () => Promise<void>; preparation?: boolean } = {}) {
  const [founder, direct] = useState(false);
  useEffect(() => {
    if (onVerified) return;
    let active = true;
    request("me/staff-preparation")
      .then((result) => {
        if (
          active &&
          (result as { founder_direct?: boolean })?.founder_direct === true
        )
          direct(true);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [onVerified]);
  const [ticket, set] = useState("");
  const [error, warn] = useState("");
  const [busy, wait] = useState(false);
  async function enter(data: FormData) {
    wait(true);
    warn("");
    try {
      if (founder && !onVerified) {
        await request("staff/session", "POST");
        window.location.reload();
        return;
      }
      if (!ticket) {
        set(
          challenge.parse(
            await request("auth/challenges", "POST", { purpose: "reauth" }),
          ).challenge_id,
        );
      } else {
        await request("auth/verify", "POST", {
          purpose: "reauth",
          challenge_id: ticket,
          code: data.get("code"),
          factor: data.get("factor"),
        });
        if (onVerified) {
          set("");
          await onVerified();
          return;
        }
        await request("staff/session", "POST");
        window.location.reload();
      }
    } catch {
      warn("Check your sign-in, verification codes and staff permissions.");
      set("");
    } finally {
      wait(false);
    }
  }
  if (founder && !onVerified)
    return (
      <section className="caseBox staffPanel">
        <h2>Founder access</h2>
        <p>Open the staging workspace with your signed-in account.</p>
        {error && <p role="alert">Sign in again to open the workspace.</p>}
        <button
          className="caseSubmit"
          disabled={busy}
          onClick={() => enter(new FormData())}
        >
          Open admin workspace
        </button>
      </section>
    );
  return (
    <form
      className="caseBox staffPanel"
      onSubmit={(e) => {
        e.preventDefault();
        enter(new FormData(e.currentTarget));
      }}
    >
      <h2>
        {preparation
          ? "Verify your identity"
          : onVerified
            ? "Verify invitation"
            : "Staff sign-in"}
      </h2>
      <p>
        {preparation
          ? "Enter the email code and a new code from your authenticator app."
          : onVerified
            ? "Verify your account with email and your authenticator to accept."
            : "Use your staff account and authenticator. Opening a staff session replaces your previous one."}
      </p>
      {ticket && (
        <>
          <label>
            Email code
            <input
              name="code"
              required
              autoComplete="one-time-code"
              inputMode="numeric"
            />
          </label>
          <label>
            Authenticator code
            <input
              required
              name="factor"
              inputMode="numeric"
              autoComplete="off"
            />
          </label>
        </>
      )}
      {error && <p role="alert">{error}</p>}
      <button className="caseSubmit" disabled={busy}>
        {ticket
          ? preparation
            ? "Confirm identity"
            : onVerified
              ? "Verify and accept"
              : "Open staff session"
          : "Request email code"}
      </button>
    </form>
  );
}
