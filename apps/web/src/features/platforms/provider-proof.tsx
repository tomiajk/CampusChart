import { useState, type FormEvent } from "react";
import { challenge, request, AccountError } from "../../services/account";

export function ProviderProof({ verified }: { verified: () => void }) {
  const [ticket, issue] = useState("");
  const [busy, wait] = useState(false);
  const [error, warn] = useState("");
  async function verify(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fields = new FormData(e.currentTarget);
    wait(true);
    warn("");
    try {
      const purpose = "reauth";
      if (!ticket) {
        issue(
          challenge.parse(await request("auth/challenges", "POST", { purpose }))
            .challenge_id,
        );
        return;
      }
      const result = await request("auth/verify", "POST", {
        purpose,
        challenge_id: ticket,
        code: fields.get("code"),
        ...(fields.get("factor") ? { factor: fields.get("factor") } : {}),
      });
      if (result !== null) throw Error();
      verified();
    } catch (e) {
      warn(
        e instanceof AccountError
          ? e.message
          : "Verification failed. Try again.",
      );
    } finally {
      wait(false);
    }
  }
  return (
    <form className="joinForm" onSubmit={verify}>
      <fieldset disabled={busy}>
        <legend>Verify your account to manage YouTube access</legend>
        {ticket && (
          <>
            <label>
              Verification code
              <input
                name="code"
                required
                autoComplete="one-time-code"
                inputMode="numeric"
                pattern="[0-9]{6}"
              />
            </label>
            <label>
              Authenticator code if enabled
              <input name="factor" autoComplete="off" />
            </label>
          </>
        )}
        {error && <p role="alert">{error}</p>}
        <button>{ticket ? "Verify account" : "Send verification code"}</button>
        {ticket && (
          <button
            type="button"
            onClick={() => {
              issue("");
              warn("");
            }}
          >
            Start over
          </button>
        )}
      </fieldset>
    </form>
  );
}
