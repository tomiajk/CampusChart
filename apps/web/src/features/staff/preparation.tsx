"use client";
import { Loading } from "../../components/loading";
import Link from "next/link";
import { useState, useEffect } from "react";
import { z } from "zod";
import { uuid } from "../../lib/charts";
import { request } from "../../services/account";
import { Session } from "./session";
const status = z.object({
  account_id: uuid,
  founder_direct: z.boolean(),
  proof_seconds: z.number().int().nonnegative(),
});
export function Preparation() {
  const [founder, direct] = useState(false);
  const [id, setID] = useState(""),
    [expires, setExpires] = useState(0),
    [now, tick] = useState(0),
    [failed, fail] = useState(false);
  async function load() {
    const start = Date.now();
    try {
      const data = status.parse(await request("me/staff-preparation"));
      direct(data.founder_direct);
      setID(data.account_id);
      setExpires(start + data.proof_seconds * 1000);
      tick(Date.now());
      fail(false);
    } catch {
      setID("");
      fail(true);
    }
  }
  useEffect(() => {
    void load();
    const timer = setInterval(() => tick(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const seconds = Math.max(0, Math.floor((expires - now) / 1000));
  return (
    <article className="narrowCC settingsPage">
      <h1>Prepare for staff access</h1>
      <p>
        Use this page only when arranging access with your deployment
        administrator. Verification alone grants no permissions.
      </p>
      {failed ? (
        <p role="alert">
          Preparation unavailable. <Link href="/sign-in">Sign in</Link> and
          return to this page.
        </p>
      ) : !id ? (
        <Loading label="Checking your session…" />
      ) : (
        <>
          <h2>Your account ID</h2>
          <p style={{ overflowWrap: "anywhere" }}>
            <code>{id}</code>
          </p>
          <p>
            Share only this ID privately with your administrator. Keep your
            codes and setup key private.
          </p>
          {founder ? (
            <Link href="/staff/admin">Go to administration</Link>
          ) : seconds > 0 ? (
            <p>
              Authenticator proof active for {seconds} seconds. After
              provisioning, <Link href="/staff/roles">sign in to staff</Link>{" "}
              with fresh codes.
            </p>
          ) : (
            <>
              <p>
                Set up an authenticator in{" "}
                <Link href="/account/settings">Sign-in &amp; recovery</Link>{" "}
                first. Verify when both administrators are ready.
              </p>
              <Session preparation onVerified={load} />
            </>
          )}
        </>
      )}
    </article>
  );
}
