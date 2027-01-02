"use client";
import { Loading } from "../../components/loading";
import { LogOut, ShieldCheck } from "lucide-react";
import { StaffNav } from "../staff/nav";
import { Platforms } from "../platforms/platforms";
import { AdminDashboardLink, Dashboard } from "./dashboard";
import { Edit } from "./edit";
import { Settings } from "./settings";
import { Verification } from "./verification";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import {
  AccountError,
  challenge,
  currentIdentity,
  request,
} from "../../services/account";
import { getDemo, saveDemo } from "./demo";
import { account, phoneNumber, type Account } from "./model";
import { Setup } from "./setup";
import { Lifecycle } from "./lifecycle";

export function Phone() {
  const [stage, set] = useState<"start" | "reauth" | "phone" | "done">("start");
  const [ticket, issue] = useState("");
  const [number, change] = useState("");
  const [error, warn] = useState("");
  const [busy, wait] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const fields = new FormData(event.currentTarget);
    warn("");
    wait(true);
    try {
      if (stage === "start") {
        if (!/^\+[1-9]\d{7,14}$/.test(phoneNumber(number)))
          throw new AccountError(
            0,
            "Enter a Nigerian mobile number or include your country code.",
          );
        issue(
          challenge.parse(
            await request("auth/challenges", "POST", { purpose: "reauth" }),
          ).challenge_id,
        );
        set("reauth");
      } else {
        await request("auth/verify", "POST", {
          purpose: stage,
          challenge_id: ticket,
          code: fields.get("code"),
          ...(fields.get("factor") ? { factor: fields.get("factor") } : {}),
        });
        if (stage === "reauth") {
          set("start");
          issue(
            challenge.parse(
              await request("auth/challenges", "POST", {
                purpose: "phone",
                target: phoneNumber(number),
              }),
            ).challenge_id,
          );
          set("phone");
        } else set("done");
      }
    } catch (e) {
      warn(
        e instanceof AccountError
          ? e.message
          : "Could not verify your phone. Try again.",
      );
    } finally {
      wait(false);
    }
  }
  if (stage === "done") return <p role="status">Phone verified.</p>;
  return (
    <form method="post" onSubmit={submit}>
      <fieldset disabled={busy} key={stage}>
        {stage === "start" ? (
          <>
            <label>
              Phone number
              <input
                type="tel"
                required
                value={number}
                onChange={(e) => change(e.target.value)}
              />
            </label>
            <small>
              This replaces any existing number and signs out other devices.
              Wait at least a minute after signing in.
            </small>
          </>
        ) : (
          <>
            <label>
              {stage === "reauth"
                ? "Email verification code"
                : "SMS code for " + phoneNumber(number)}
              <input
                name="code"
                required
                inputMode="numeric"
                pattern="[0-9]{6}"
                autoComplete="one-time-code"
              />
            </label>
            {stage === "reauth" && (
              <label>
                Authenticator code if enabled
                <input name="factor" />
              </label>
            )}
          </>
        )}
        <button>
          {stage === "start"
            ? "Send confirmation email"
            : stage === "reauth"
              ? "Verify and send SMS"
              : "Verify phone"}
        </button>
      </fieldset>
      {error && <p role="alert">{error}</p>}
    </form>
  );
}

export function AccountPage({
  sample,
  view,
}: {
  sample: boolean;
  view: "home" | "edit" | "settings" | "verification" | "status" | "platforms";
}) {
  const router = useRouter();
  const [profile, show] = useState<Account | null>();
  const [admin, setAdmin] = useState(false);
  const [addingArtist, addArtist] = useState(false);
  const [denied, setDenied] = useState(false);
  const [notice, say] = useState("");
  const [error, warn] = useState("");

  const [busy, wait] = useState(false);
  useEffect(() => {
    let active = true;
    if (sample) {
      const saved = getDemo();
      if (saved?.active) show(account.parse(saved));
      else router.replace("/sign-in");
    } else
      currentIdentity()
        .then((result) => {
          if (!active) return;
          if (result === "admin") setAdmin(true);
          else show(result);
        })
        .catch((e) => {
          if (!active) return;
          if (e instanceof AccountError && e.status === 401)
            router.replace("/sign-in");
          else {
            setDenied(e instanceof AccountError && e.status === 403);
            warn("Could not load your profile. Try again later.");
          }
        });
    return () => {
      active = false;
    };
  }, [sample, router]);
  async function logout() {
    wait(true);
    if (sample) {
      const saved = getDemo();
      if (saved) saveDemo({ ...saved, active: false });
      router.replace("/sign-in");
      return;
    }
    try {
      await request("auth/logout", "POST");
      window.location.replace("/sign-in");
    } catch {
      warn("Sign-out could not be confirmed. Reload and try again.");
      wait(false);
    }
  }
  if (admin)
    return (
      <article className="personal adminAccount">
        <div className="adminSeal"><ShieldCheck size={28} /> Staff workspace</div>
        <h1>Administrator</h1>
        <AdminDashboardLink />
        <StaffNav active="" />
        <button className="dashButton logoutCC" disabled={busy} onClick={logout}>
          <LogOut size={17} aria-hidden /> Sign out
        </button>
        {error && <p role="alert">{error}</p>}
      </article>
    );
  if (profile === null || (profile && addingArtist))
    return (
      <div className="narrowCC">
        <Setup
          fan={profile ?? undefined}
          cancel={addingArtist ? () => addArtist(false) : undefined}
          complete={(result, message) => {
            addArtist(false);
            show(result);
            say(message);
          }}
        />
        {error && <p role="alert">{error}</p>}
        {!addingArtist && (
          <button disabled={busy} onClick={logout}>
            <LogOut size={17} aria-hidden /> Sign out
          </button>
        )}
      </div>
    );
  const signOut = (
    <button className="dashButton logoutCC" disabled={busy} onClick={logout}>
      <LogOut size={17} aria-hidden /> Sign out
    </button>
  );
  return (
    <div className="personal">
      {error && <p role="alert">{error}</p>}
      {!profile && denied && <Lifecycle restore />}
      {!profile ? (
        error ? (
          signOut
        ) : (
          <Loading label="Loading account…" overlay />
        )
      ) : view === "platforms" ? (
        <Platforms profile={profile} sample={sample} />
      ) : view === "verification" || view === "status" ? (
        <Verification
          profile={profile}
          sample={sample}
          status={view === "status"}
        />
      ) : view === "edit" ? (
        <Edit profile={profile} sample={sample} />
      ) : view === "settings" ? (
        <Settings
          profile={profile}
          sample={sample}
          update={show}
          phone={<Phone />}
        >
          {signOut}
        </Settings>
      ) : (
        <Dashboard profile={profile} sample={sample} update={show}>
          {!sample && profile.role === "fan" && (
            <button className="dashButton" onClick={() => addArtist(true)}>
              Add artist profile
            </button>
          )}
          {notice && <p role="status">{notice}</p>}
          {signOut}
        </Dashboard>
      )}
    </div>
  );
}
