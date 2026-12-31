"use client";
import Link from "next/link";
import { useState, useEffect, useRef, type FormEvent } from "react";
import { ShieldCheck } from "lucide-react";
import { AccountError, request } from "../../services/account";
import { StaffNav } from "./nav";
import { Session } from "./session";
import {
  examples,
  lookup,
  verifiedAccount,
  type Account,
} from "./support-model";
import { when } from "./model";

function focus(node: HTMLElement | null) {
  node?.focus();
}

export function Support({ sample }: { sample: boolean }) {
  const [id, identify] = useState(sample ? examples[0].id : ""),
    [ref, record] = useState(sample ? "CASE-123" : "");
  const [account, show] = useState<Account>(),
    [error, warn] = useState(""),
    [login, auth] = useState(false),
    [pending, wait] = useState<"lookup" | "logout" | null>(null);
  const busy = pending !== null;
  const active = useRef<AbortController | null>(null);
  const input = useRef<HTMLInputElement>(null);
  function clear() {
    active.current?.abort();
    active.current = null;
    show(undefined);
    warn("");
    auth(false);
    wait(null);
  }
  function reset() {
    clear();
    identify("");
    record("");
    input.current?.focus();
  }
  useEffect(() => {
    function hide() {
      active.current?.abort();
      active.current = null;
      show(undefined);
      identify("");
      record("");
      warn("");
      auth(false);
      wait(null);
    }
    window.addEventListener("pagehide", hide);
    return () => {
      active.current?.abort();
      window.removeEventListener("pagehide", hide);
    };
  }, []);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    clear();
    const parsed = lookup.safeParse({ id: id.trim(), reference: ref.trim() });
    if (!parsed.success) {
      warn(
        "Enter an account UUID and a valid case reference such as CASE-123.",
      );
      return;
    }
    const fields = parsed.data;
    const controller = new AbortController();
    active.current = controller;
    wait("lookup");
    try {
      const data = sample
        ? examples.find((item) => item.id === fields.id)
        : await request(
            "staff/support/" + fields.id,
            "GET",
            undefined,
            AbortSignal.any([controller.signal, AbortSignal.timeout(12000)]),
            fields.reference,
          );
      if (controller.signal.aborted) return;
      if (sample && !data) throw new AccountError(404, "");
      show(verifiedAccount(data, fields.id));
    } catch (e) {
      if (controller.signal.aborted) return;
      const status = e instanceof AccountError ? e.status : 0;
      if (status === 401 || status === 403) {
        identify("");
        record("");
        auth(true);
        warn(
          "Support access requires a current staff session, fresh verification and permission for this account.",
        );
      } else
        warn(
          status === 404
            ? "No account available for this ID. Check the case details and lookup availability."
            : status === 429
              ? "Too many lookups. Wait before trying again."
              : "Could not verify the account response. No contact details shown.",
        );
    } finally {
      if (active.current === controller) {
        active.current = null;
        wait(null);
      }
    }
  }
  async function logout() {
    reset();
    wait("logout");
    try {
      await request("staff/session", "DELETE");
      window.location.replace("/account");
    } catch {
      warn("Staff sign-out could not be confirmed. Try again.");
      wait(null);
    }
  }
  return (
    <article className="personal staffCC adminCC">
      <small>
        {sample
          ? "Staff preview · Fictional accounts"
          : "Support workspace · Confidential"}
      </small>
      <h1>Customer support</h1>
      <StaffNav active="Customer support" />
      <div className="staffTools">
        {sample ? (
          <button
            className="dashButton"
            onClick={() => window.location.reload()}
          >
            Reset preview
          </button>
        ) : (
          <button className="dashButton" disabled={busy} onClick={logout}>
            End staff session
          </button>
        )}
      </div>
      <fieldset disabled={pending === "logout"}>
        <div className="staffColumns">
          <div>
            <section className="staffPanel">
              <h2>Account lookup</h2>
              <p>
                Use the account ID from an active support case. Each lookup is
                tied to its case reference.
              </p>
              <form className="caseBox" autoComplete="off" onSubmit={submit}>
                <label>
                  Account ID
                  <input
                    required
                    ref={input}
                    value={id}
                    onChange={(e) => {
                      clear();
                      identify(e.target.value);
                    }}
                    placeholder="Account UUID"
                    autoCapitalize="none"
                    spellCheck={false}
                  />
                </label>
                <label>
                  Case reference
                  <input
                    required
                    value={ref}
                    onChange={(e) => {
                      clear();
                      record(e.target.value);
                    }}
                    placeholder="CASE-123"
                    autoCapitalize="none"
                    spellCheck={false}
                  />
                  <small>
                    Start with a letter. Use 3–80 letters, digits, hyphens or
                    underscores. Leave out personal details and secrets.
                  </small>
                </label>
                <button disabled={busy} className="caseSubmit">
                  {pending === "lookup"
                    ? "Checking account…"
                    : "Look up account"}
                </button>
              </form>
              <div className="staffTools">
                <button type="button" className="dashButton" onClick={reset}>
                  Clear lookup
                </button>
              </div>
              {sample && (
                <div className="staffNote">
                  <strong>Sample accounts</strong>
                  <p>
                    Select a fictional ID and enter a case reference to try the
                    lookup.
                  </p>
                  <div className="staffTools">
                    {examples.map((item) => (
                      <button
                        key={item.id}
                        className="dashButton"
                        onClick={() => {
                          clear();
                          identify(item.id);
                        }}
                      >
                        Use …{item.id.slice(-3)}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </section>
          </div>
          <div>
            {error && (
              <section className="staffPanel">
                <p role="alert" tabIndex={-1} ref={focus}>
                  {error}
                </p>
              </section>
            )}
            {login && <Session />}
            {account ? (
              <section
                className="staffPanel"
                role="status"
                tabIndex={-1}
                ref={focus}
              >
                <span className="grantCC ok">Masked contact</span>
                <h2>{account.email}</h2>
                <h3>Account ID</h3>
                <p>{account.id}</p>
                <h3>Account created</h3>
                <p>{when(account.created_at)}</p>
                <h3>Case reference</h3>
                <p>{ref.trim()}</p>
                <button className="dashButton" onClick={reset}>
                  Finish case lookup
                </button>
              </section>
            ) : (
              !error && (
                <section className="staffPanel">
                  <ShieldCheck aria-hidden size={30} />
                  <h2>Masked contact details</h2>
                  <p>
                    Only the first character of the email is shown. A match
                    alone cannot verify account ownership.
                  </p>
                  <p>Clear the lookup before moving to another case.</p>
                </section>
              )
            )}
            <section className="staffPanel">
              <h2>Case follow-up</h2>
              <p>
                Use the original reference for follow-up. Case review and audit
                history require separate permissions.
              </p>
              <Link
                className="lineCC"
                prefetch={false}
                href="/staff/moderation"
              >
                Review cases ›
              </Link>
              <Link className="lineCC" prefetch={false} href="/staff/audit">
                Audit logs ›
              </Link>
            </section>
          </div>
        </div>
      </fieldset>
    </article>
  );
}
