import { useState } from "react";
import { z } from "zod";
import { AccountError, challenge, request } from "../../services/account";

const enrollment = z.object({ uri: z.string(), proof: z.string().min(1) });
const recovery = z.object({
  backup_codes: z.array(z.string().min(1)).length(10),
});

export function Authenticator() {
  const [ticket, setTicket] = useState("");
  const [setup, setSetup] = useState<{ secret: string; proof: string }>();
  const [codes, setCodes] = useState<string[] | null>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function submit(data: FormData) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      if (setup) {
        const result = recovery.parse(
          await request("me/factor/confirm", "POST", {
            proof: setup.proof,
            code: data.get("code"),
          }),
        );
        setSetup(undefined);
        setCodes(result.backup_codes);
        return;
      }
      if (ticket) {
        await request("auth/verify", "POST", {
          purpose: "reauth",
          challenge_id: ticket,
          ...(data.get("factor") ? { factor: data.get("factor") } : {}),
          code: data.get("code"),
        });
        setTicket("");
      }
      try {
        const result = enrollment.parse(await request("me/factor", "POST"));
        const secret = new URL(result.uri).searchParams.get("secret");
        if (!secret || !/^[A-Z2-7]+$/.test(secret)) throw Error();
        setSetup({ secret, proof: result.proof });
      } catch (e) {
        if (e instanceof AccountError && e.status === 403) {
          setTicket(
            challenge.parse(
              await request("auth/challenges", "POST", { purpose: "reauth" }),
            ).challenge_id,
          );
        } else if (e instanceof AccountError && e.status === 409)
          setCodes(null);
        else throw e;
      }
    } catch (e) {
      setError(
        e instanceof AccountError
          ? e.message
          : "Could not complete setup. Check your connection and try again.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="joinForm">
      <h3>Authenticator app</h3>
      {codes === null ? (
        <p role="status">Authenticator enabled.</p>
      ) : codes ? (
        <>
          <p role="status">
            Authenticator enabled. Save these single-use backup codes somewhere
            private. You won’t see them again.
          </p>
          <ul>
            {codes.map((code, i) => (
              <li key={i}>
                <code>{code}</code>
              </li>
            ))}
          </ul>
          <button type="button" onClick={() => setCodes(null)}>
            I saved my backup codes
          </button>
        </>
      ) : (
        <form
          key={setup ? "confirm" : ticket ? "email" : "start"}
          onSubmit={(e) => {
            e.preventDefault();
            void submit(new FormData(e.currentTarget));
          }}
        >
          {setup && (
            <>
              <p>
                In your authenticator app, add CampusCharts as a time-based
                account. Enter this private setup key and never share it.
              </p>
              <code style={{ overflowWrap: "anywhere" }}>{setup.secret}</code>
              <p>Confirming signs out your other devices.</p>
            </>
          )}
          {(setup || ticket) && (
            <label>
              {setup ? "Authenticator code" : "Code sent to your email"}
              <input
                name="code"
                required
                inputMode="numeric"
                autoComplete="one-time-code"
                pattern="[0-9]{6}"
              />
            </label>
          )}
          {ticket && (
            <label>
              Existing authenticator code (only if already enabled)
              <input name="factor" autoComplete="off" />
            </label>
          )}{" "}
          {error && <p role="alert">{error}</p>}
          <button disabled={busy}>
            {setup
              ? "Confirm authenticator"
              : ticket
                ? "Verify email"
                : "Set up authenticator"}
          </button>
          {(setup || ticket) && (
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                setSetup(undefined);
                setTicket("");
                setError("");
              }}
            >
              Cancel
            </button>
          )}
        </form>
      )}
    </section>
  );
}
