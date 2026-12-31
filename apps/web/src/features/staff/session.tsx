import { useState } from "react";
import { challenge, request } from "../../services/account";

export function Session({
  onVerified,
}: { onVerified?: () => Promise<void> } = {}) {
  const [ticket, set] = useState("");
  const [error, warn] = useState("");
  const [busy, wait] = useState(false);
  async function enter(data: FormData) {
    wait(true);
    warn("");
    try {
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
  return (
    <form
      className="caseBox staffPanel"
      onSubmit={(e) => {
        e.preventDefault();
        enter(new FormData(e.currentTarget));
      }}
    >
      <h2>{onVerified ? "Verify invitation" : "Staff sign-in"}</h2>
      <p>
        {onVerified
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
          ? onVerified
            ? "Verify and accept"
            : "Open staff session"
          : "Request email code"}
      </button>
    </form>
  );
}
