"use client";
import { Loading } from "../../components/loading";
import { RotateCw, PencilLine } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import {
  AccountError,
  challenge,
  loginResult,
  request,
} from "../../services/account";
import { phoneNumber } from "./model";
import { getDemo, saveDemo, newCode } from "./demo";
import { Setup } from "./setup";
import { Recovery } from "./recovery";

type Stage =
  | "contact"
  | "google"
  | "email"
  | "phone"
  | "factor"
  | "device"
  | "setup"
  | "recovery";
type Device = { id: string; device: string; last_used: string };
export function Access({
  sample,
  register,
}: {
  sample: boolean;
  register: boolean;
}) {
  const [methods, setMethods] = useState<string[] | null>(null);
  useEffect(() => {
    if (sample) return;
    const controller = new AbortController();
    async function discover() {
      try {
        const result = await request(
          "capabilities",
          "GET",
          undefined,
          AbortSignal.any([controller.signal, AbortSignal.timeout(12000)]),
        );
        if (
          !result ||
          typeof result !== "object" ||
          !("capabilities" in result) ||
          !Array.isArray(result.capabilities) ||
          !result.capabilities.every(
            (item: unknown) => typeof item === "string",
          )
        )
          throw new Error("Invalid capabilities");
        if (!controller.signal.aborted) setMethods(result.capabilities);
      } catch {
        if (!controller.signal.aborted) setMethods([]);
      }
    }
    void discover();
    window.addEventListener("focus", discover);
    return () => {
      controller.abort();
      window.removeEventListener("focus", discover);
    };
  }, [sample]);
  const enabled = (name: string) =>
    sample || methods?.includes("identity." + name);
  const open = !register || enabled("signup");
  const canEmail = open && enabled("email");
  const canGoogle = open && enabled("google");
  const router = useRouter();
  const [stage, go] = useState<Stage>("contact");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [google, setGoogle] = useState(false);
  const [code, setCode] = useState("");
  const [ticket, setTicket] = useState("");
  const [devices, list] = useState<Device[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, warn] = useState("");
  const popup = useRef<Window | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => () => popup.current?.close(), []);
  useEffect(() => {
    heading.current?.focus();
  }, [stage]);
  function move(step: Stage) {
    setCode("");
    warn("");
    go(step);
  }
  function finishDemo() {
    const stored = getDemo();
    if (!stored || stored.email !== email || (google && !stored.google))
      throw new AccountError(
        0,
        "No matching sample profile. Sign up or try the email you used.",
      );
    saveDemo({ ...stored, active: true });
    router.replace("/account");
  }
  function demoVerified() {
    if (register && phone.trim()) {
      setTicket(newCode());
      move("phone");
    } else if (register) move("setup");
    else finishDemo();
  }
  function continueLogin(raw: unknown) {
    const result = loginResult.safeParse(raw);
    if (!result.success)
      throw new AccountError(
        0,
        "Could not complete sign-in. Try your email instead.",
      );
    const data = result.data;
    if ("account_id" in data) {
      window.location.replace("/account");
      return;
    }
    setTicket(data.proof);
    if ("sessions" in data) {
      list(data.sessions);
      move("device");
    } else move("factor");
  }
  async function send() {
    if (sample) setTicket(newCode());
    else
      setTicket(
        challenge.parse(
          await request("auth/challenges", "POST", {
            purpose: "login",
            target: email.trim().toLowerCase(),
          }),
        ).challenge_id,
      );
    move("email");
  }
  async function startGoogle() {
    if (sample) {
      move("google");
      return;
    }
    // Only inspect the Go callback after the provider returns to this origin.
    const child = window.open(
      "about:blank",
      "_blank",
      "popup,width=480,height=680",
    );
    if (!child)
      throw new AccountError(
        0,
        "Allow the Google window or use email instead.",
      );
    popup.current = child;
    try {
      const data = await request("auth/google", "POST", { link: false });
      const url = new URL(data.url);
      if (url.origin !== "https://accounts.google.com")
        throw new AccountError(0, "Google sign-in is unavailable.");
      child.location.replace(url.href);
      const deadline = Date.now() + 300000;
      while (!child.closed && Date.now() < deadline) {
        await new Promise((resolve) => setTimeout(resolve, 400));
        let raw = "";
        try {
          if (
            child.location.origin === location.origin &&
            child.location.pathname === "/v1/auth/google/callback" &&
            child.document.readyState === "complete"
          )
            raw = child.document.body.innerText;
        } catch {
          continue;
        }
        if (raw) {
          continueLogin(JSON.parse(raw));
          return;
        }
      }
      throw new AccountError(
        0,
        "Google sign-in ended. Try again or use email.",
      );
    } finally {
      child.close();
      popup.current = null;
    }
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const fields = new FormData(event.currentTarget);
    setBusy(true);
    warn("");
    try {
      if (stage === "contact") {
        if (phone.trim() && !/^\+[1-9]\d{7,14}$/.test(phoneNumber(phone)))
          throw new AccountError(
            0,
            "Enter a Nigerian mobile number or include the country code.",
          );
        const viaGoogle =
          (event.nativeEvent as SubmitEvent).submitter?.getAttribute(
            "value",
          ) === "google";
        if (!(viaGoogle ? canGoogle : canEmail)) return;
        setGoogle(viaGoogle);
        if (viaGoogle) return await startGoogle();
        await send();
      } else if (stage === "google") {
        setEmail("ada@example.com");
        if (register) demoVerified();
        else {
          const stored = getDemo();
          if (!stored?.google || stored.email !== "ada@example.com")
            throw new AccountError(
              0,
              "This sample Google account is not linked. Try email.",
            );
          saveDemo({ ...stored, active: true });
          router.replace("/account");
        }
      } else if (stage === "email" || stage === "phone") {
        if (sample) {
          if (code !== ticket)
            throw new AccountError(0, "That code doesn’t match. Try again.");
          if (stage === "phone") move("setup");
          else demoVerified();
        } else
          continueLogin(
            await request("auth/verify", "POST", {
              challenge_id: ticket,
              purpose: "login",
              code,
            }),
          );
      } else if (stage === "factor" || stage === "device") {
        continueLogin(
          await request("auth/continue", "POST", {
            proof: ticket,
            ...(stage === "factor"
              ? { factor: code }
              : { replace: fields.get("replace") }),
          }),
        );
      }
    } catch (e) {
      warn(
        e instanceof AccountError
          ? e.message
          : "Could not complete this step. Please try again.",
      );
    } finally {
      setBusy(false);
    }
  }
  if (stage === "recovery")
    return <Recovery sample={sample} cancel={() => move("contact")} />;
  if (stage === "contact" && enabled("demo") && !sample)
    return (
      <section className="joinForm">
        <h1>Try CampusCharts</h1>
        <p>Explore with a new fan or artist profile. Use fictional details and sample artwork only.</p>
        <p>This staging account is temporary. Signing out ends access.</p>
        <button type="button" className="primary" disabled={busy} onClick={async () => {
          setBusy(true);
          try {
            continueLogin(await request("auth/demo", "POST", {}));
          } catch (e) {
            warn(e instanceof AccountError ? e.message : "Could not start a demo.");
            setBusy(false);
          }
        }}>Start a demo</button>
        {error && <p role="alert">{error} <Link href="/account">Open account</Link></p>}
      </section>
    );
  if (stage === "setup")
    return (
      <Setup
        demo={{
          phone: phoneNumber(phone),
          email: email.trim().toLowerCase(),
          google,
        }}
      />
    );
  return (
    <form
      onSubmit={submit}
      className="joinForm"
      method="post"
      data-stage={stage}
    >
      <h1 ref={heading} tabIndex={-1}>
        {stage === "contact"
          ? register
            ? "Sign up"
            : "Sign in"
          : stage === "google"
            ? "Continue with Google"
            : stage === "device"
              ? "Choose a device"
              : stage === "factor"
                ? "Two-step verification"
                : stage === "email"
                  ? "Verify your email"
                  : "Verify your phone"}
      </h1>
      <fieldset disabled={busy} key={stage}>
        {stage === "contact" ? (
          <>
            <p>
              {register
                ? "Create your CampusCharts profile."
                : "Welcome back to CampusCharts."}
            </p>
            {!canEmail && !canGoogle && (
              <p role="status">
                {methods === null
                  ? "Checking availability…"
                  : "Unavailable right now. Reload to try again."}
              </p>
            )}
            <label>
              Email address
              <input
                disabled={!canEmail}
                name="contact"
                required
                type="email"
                autoComplete="email"
                maxLength={254}
                placeholder="you@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </label>
            {register && sample && (
              <label>
                Phone number (optional)
                <input
                  name="phone"
                  type="tel"
                  autoComplete="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+234 801 234 5678"
                />
                <small>Verify this number separately.</small>
              </label>
            )}
            <button disabled={!canEmail} className="primary">
              Get email code →
            </button>
            {canEmail && canGoogle && <div className="divider">or</div>}
            <button
              disabled={!canGoogle}
              formNoValidate
              value="google"
              className="secondary"
            >
              <svg
                width="20"
                height="20"
                viewBox="0 0 24 24"
                aria-hidden="true"
              >
                <path
                  fill="#4285F4"
                  d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.76h3.56c2.08-1.92 3.28-4.74 3.28-8.09Z"
                />
                <path
                  fill="#34A853"
                  d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.56-2.76c-.99.66-2.25 1.06-3.72 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84A11 11 0 0 0 12 23Z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.84 14.11a6.62 6.62 0 0 1 0-4.22V7.05H2.18a11 11 0 0 0 0 9.9Z"
                />
                <path
                  fill="#EA4335"
                  d="M12 5.36c1.62 0 3.06.56 4.2 1.64l3.15-3.15A10.56 10.56 0 0 0 12 1a11 11 0 0 0-9.82 6.05l3.66 2.84C6.71 7.29 9.14 5.36 12 5.36Z"
                />
              </svg>
              Continue with Google
            </button>
            <div className="accessHelp">
            {!register && enabled("recovery") && (
              <button
                type="button"
                className="textButton"
                onClick={() => move("recovery")}
              >
                Recover account
              </button>
            )}
            <Link href={register ? "/sign-in" : "/sign-up"}>
              {register
                ? <>Already have an account? <strong>Sign in</strong></>
                : <><span>New to CampusCharts? </span><strong>Sign up</strong></>}
            </Link>
            </div>
            <small>
              {sample
                ? "Use sample details. No messages are sent. Google is simulated. Completing sign-up replaces the saved demo profile."
                : "Verification signs you in or creates an account if registration is open. You can add a phone after setup."}
            </small>
          </>
        ) : stage === "google" ? (
          <>
            <p>Simulated account selection</p>
            <button>Ada · ada@example.com</button>
          </>
        ) : stage === "device" ? (
          <>
            <p>Signing in will sign out the device you select.</p>
            {devices.map((d) => (
              <label className="pick" key={d.id}>
                <input type="radio" required name="replace" value={d.id} />
                {d.device} · {new Date(d.last_used).toLocaleDateString()}
              </label>
            ))}
            <button>Replace selected device</button>
          </>
        ) : (
          <>
            <p>
              {stage === "factor"
                ? "Enter your authenticator or backup code."
                : "Enter the six-digit code for " +
                  (stage === "email" ? email : phoneNumber(phone)) +
                  "."}
            </p>
            {sample && (
              <div className="demoCode">
                Demo code <b>{ticket}</b>
              </div>
            )}
            <label>
              Verification code
              <input
                name="code"
                required
                autoComplete="one-time-code"
                inputMode={stage === "factor" ? "text" : "numeric"}
                maxLength={stage === "factor" ? 100 : 6}
                pattern={stage === "factor" ? undefined : "[0-9]{6}"}
                value={code}
                onChange={(e) => setCode(e.target.value)}
              />
            </label>
            <button>Verify and continue</button>
            {stage !== "factor" && (
              <button
                type="button"
                className="secondary resendCC"
                onClick={async () => {
                  setBusy(true);
                  try {
                    if (stage === "phone") {
                      setTicket(newCode());
                      move("phone");
                    } else await send();
                  } catch (e) {
                    warn(
                      e instanceof AccountError
                        ? e.message
                        : "Try again later.",
                    );
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                <RotateCw size={15} aria-hidden /> New code
              </button>
            )}
          </>
        )}
        {stage !== "contact" && (
          <button
            className="textButton changeCC"
            type="button"
            onClick={() => move("contact")}
          >
            {stage === "email" || stage === "phone"
              ? <><PencilLine size={15} aria-hidden /> Change details</>
              : "Cancel"}
          </button>
        )}
      </fieldset>
      {busy && <Loading label="Please wait…" overlay />}
      {error && <p role="alert">{error}</p>}
    </form>
  );
}
