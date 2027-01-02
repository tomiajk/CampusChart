"use client";
import { Loading } from "../../components/loading";
import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { z } from "zod";
import { AccountError, challenge, request } from "../../services/account";
import { uuid } from "../../lib/charts";
import { getDemo, newCode, saveDemo } from "./demo";
import { phoneNumber } from "./model";

const channels = {
  recover_email: "Verified email",
  recover_phone: "Recovery phone",
  manual: "I can’t access either",
};
type Channel = keyof typeof channels;
const session = z.object({ account_id: uuid, session_id: uuid });
const review = z.object({ review_id: uuid });

export function Recovery({
  sample,
  cancel,
}: {
  sample: boolean;
  cancel: () => void;
}) {
  const router = useRouter();
  const [channel, choose] = useState<Channel>("recover_email");
  const [ticket, setTicket] = useState("");
  const [target, setTarget] = useState("");
  const [replacement, setReplacement] = useState("");
  const [reference, setReference] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, warn] = useState("");
  const phone = channel === "recover_phone";
  const purpose = replacement ? "replacement" : channel;
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const data = new FormData(event.currentTarget);
    const field = (name: string) => String(data.get(name) ?? "").trim();
    setBusy(true);
    warn("");
    try {
      if (!ticket) {
        const contact = phone
          ? phoneNumber(field("target"))
          : field("target").toLowerCase();
        if (phone && !/^\+[1-9]\d{7,14}$/.test(contact))
          throw new AccountError(
            422,
            "Enter a phone number with its country code.",
          );
        const result = sample
          ? null
          : await request("auth/recovery", "POST", {
              purpose: channel,
              target: contact,
            });
        if (channel === "manual") {
          setReference(
            sample ? "Preview only" : review.parse(result).review_id,
          );
          return;
        }
        setTarget(contact);
        setTicket(sample ? newCode() : challenge.parse(result).challenge_id);
        return;
      }
      const code = field("code");
      const next = field("new_email").toLowerCase();
      const factor = field("factor");
      const result = sample
        ? null
        : await request("auth/verify", "POST", {
            purpose,
            challenge_id: ticket,
            code,
            ...(next ? { new_email: next } : {}),
            ...(factor ? { factor } : {}),
          });
      const stored = sample ? getDemo() : undefined;
      if (
        sample &&
        (!stored ||
          ticket !== code ||
          (phone ? stored.phone : stored.email) !== target)
      )
        throw new Error();
      if (purpose === "recover_phone") {
        setTicket(sample ? newCode() : challenge.parse(result).challenge_id);
        setReplacement(next);
        return;
      }
      if (sample && stored) {
        saveDemo({
          ...stored,
          active: true,
          ...(replacement ? { email: replacement, google: false } : {}),
        });
        router.replace("/account");
      } else {
        session.parse(result);
        window.location.replace("/account");
      }
    } catch (e) {
      warn(
        e instanceof AccountError && [0, 404, 422, 429].includes(e.status)
          ? e.message
          : "Could not complete recovery. Check your codes or try another recovery method.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <form className="joinForm" method="post" onSubmit={submit}>
      <h1>Recover account</h1>
      {sample && <small>Preview only. No messages or requests are sent.</small>}
      <fieldset disabled={busy} key={reference || ticket || "channels"}>
        {reference ? (
          <p role="status">
            {sample
              ? "Manual review preview"
              : "Review requested. Reference " + reference}
            . This does not grant access.
          </p>
        ) : !ticket ? (
          <>
            {(Object.keys(channels) as Channel[]).map((c) => (
              <label className="pick" key={c}>
                <input
                  type="radio"
                  name="channel"
                  checked={channel === c}
                  onChange={() => {
                    choose(c);
                    warn("");
                  }}
                />
                {channels[c]}
              </label>
            ))}
            <label>
              {phone
                ? "Verified phone number"
                : channel === "manual"
                  ? "Email where support can reach you"
                  : "Email address"}
              <input
                required
                key={channel}
                name="target"
                type={phone ? "tel" : "email"}
                autoComplete={phone ? "tel" : "email"}
              />
            </label>
            <button className="primary">
              {channel === "manual" ? "Request review" : "Send recovery code"}
            </button>
          </>
        ) : (
          <>
            <p>
              {replacement
                ? "Verify your new email at " + replacement + "."
                : "If your details match, enter the code sent to " +
                  target +
                  "."}
            </p>
            {sample && (
              <small className="demoCode">
                Sample code <b>{ticket}</b>
              </small>
            )}
            <label>
              Recovery code
              <input
                required
                name="code"
                autoComplete="one-time-code"
                inputMode="numeric"
                pattern="[0-9]{6}"
                maxLength={6}
              />
            </label>
            {!replacement && (
              <label>
                Authenticator or backup code (if enabled)
                <input name="factor" autoComplete="off" maxLength={100} />
              </label>
            )}
            {purpose === "recover_phone" && (
              <label>
                New email address
                <input required type="email" name="new_email" />
              </label>
            )}
            <small>
              Recovery signs out other devices.{" "}
              {phone && "Replacing your email also disconnects Google sign-in."}
            </small>
            <button className="primary">
              {purpose === "recover_phone"
                ? "Verify phone"
                : "Recover and sign in"}
            </button>
            <button
              type="button"
              className="secondary"
              onClick={() => {
                setReplacement("");
                setTicket("");
                warn("");
              }}
            >
              Start again
            </button>
          </>
        )}
        <button type="button" className="textButton" onClick={cancel}>
          Back to sign in
        </button>
      </fieldset>
      {busy && <Loading label="Please wait…" overlay />}
      {error && <p role="alert">{error}</p>}
    </form>
  );
}
