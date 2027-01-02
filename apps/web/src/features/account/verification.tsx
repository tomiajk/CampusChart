import { Loading } from "../../components/loading";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useEffect } from "react";
import { ShieldCheck, Shield } from "lucide-react";
import { z } from "zod";
import { request } from "../../services/account";
import { deliver, example } from "../notifications/sample";
import { Bar, Avatar } from "./dashboard";
import { getDemo, saveDemo } from "./demo";
import type { Account } from "./model";

const root = "/account/verification";
const statusPath = root + "/status";

// The owner profile does not include the public artist badge. A hidden
// profile or a missing flag must never be interpreted as a negative decision.
function ArtistBadge({ id }: { id?: string }) {
  const [badge, setBadge] = useState<boolean | "error">();
  const [attempt, retry] = useState(0);
  useEffect(() => {
    let current = true;
    if (!id) {
      setBadge("error");
      return;
    }
    request("artists/" + id)
      .then((data) => {
        const profile = z
          .object({ artist_id: z.literal(id), artist_verified: z.boolean() })
          .parse(data);
        if (current) setBadge(profile.artist_verified);
      })
      .catch(() => {
        if (current) setBadge("error");
      });
    return () => {
      current = false;
    };
  }, [id, attempt]);
  if (badge === undefined) return <Loading label="Checking artist status…" />;
  if (badge === "error")
    return (
      <>
        <p role="alert">We couldn’t confirm your public artist status.</p>
        <button
          className="dashButton"
          onClick={() => {
            setBadge(undefined);
            retry(attempt + 1);
          }}
        >
          Try again
        </button>
      </>
    );
  return (
    <>
      <h2>{badge ? "Verified artist" : "Artist not verified"}</h2>
      <p>
        This badge confirms artist identity. It is separate from student status
        and contact verification.
      </p>
      <Link className="dashButton" href={"/artists/" + id}>
        Public profile ↗
      </Link>
    </>
  );
}

const application = z.object({
  state: z.enum(["available", "pending", "declined", "verified"]),
});
function ArtistRequest() {
  const [state, setState] = useState<z.infer<typeof application>["state"]>();
  const [busy, wait] = useState(false);
  const [error, warn] = useState(false);
  async function load(send = false) {
    wait(true);
    warn(false);
    try {
      setState(
        application.parse(
          await request("me/artist-verification", send ? "POST" : "GET"),
        ).state,
      );
    } catch {
      warn(true);
    } finally {
      wait(false);
    }
  }
  useEffect(() => {
    void load();
  }, []);
  return (
    <section>
      <h2>Artist identity</h2>
      <p>
        Reviewers use your public artist profile and linked music accounts.
        Check your links before requesting a badge. Verification does not affect
        release approval or chart scores.
      </p>
      <Link className="lineCC" href="/account/platforms">
        Review platform links ›
      </Link>
      {error ? (
        <p role="alert">
          Could not confirm your request.{" "}
          <button className="dashButton" onClick={() => load()}>
            Check again
          </button>
        </p>
      ) : state === "pending" ? (
        <p role="status">Verification pending review</p>
      ) : state === "verified" ? (
        <p role="status">Verified artist</p>
      ) : state ? (
        <>
          {state === "declined" && (
            <p>
              Your request was declined. Update your public profile and links
              before applying again.
            </p>
          )}
          <button
            className="dashButton blackCC"
            disabled={busy}
            onClick={() => load(true)}
          >
            Request verification
          </button>
        </>
      ) : (
        <Loading label="Checking status…" />
      )}
    </section>
  );
}
export function Verification({
  profile,
  sample,
  status,
}: {
  profile: Account;
  sample: boolean;
  status: boolean;
}) {
  const router = useRouter();
  const [error, warn] = useState(false);
  const approved =
    !!profile.campus && profile.previewVerifiedCampus === profile.campus;
  function toggle() {
    const saved = getDemo();
    if (
      !saved?.active ||
      saved.role !== "artist" ||
      !saved.campus ||
      saved.campus !== profile.campus ||
      saved.name !== profile.name ||
      saved.previewVerifiedCampus !== profile.previewVerifiedCampus
    ) {
      warn(true);
      return;
    }
    const next = {
      ...saved,
      previewVerifiedCampus: approved ? undefined : saved.campus,
    };
    const notice = example(next, "artist", "student");
    saveDemo(notice ? deliver(next, "artist", "student", notice) : next);
    router.replace(statusPath);
  }
  return (
    <div className="narrowCC">
      <Bar title={status ? "Verification status" : "Artist verification"} />
      {profile.role !== "artist" ? (
        <p>Artist verification is only available to artist profiles.</p>
      ) : (
        <>
          <div className="whoCC">
            <Avatar p={profile} />
            <div>
              <h1>{profile.name}</h1>
              <p>{sample ? profile.campus : profile.genre}</p>
            </div>
          </div>
          {sample ? (
            <>
              <h2>{status ? "Student status" : "Student verification"}</h2>
              <div className="lineCC">
                {approved ? (
                  <ShieldCheck aria-hidden />
                ) : (
                  <Shield aria-hidden />
                )}
                <span>
                  {approved ? "Student verified" : "Verification required"}
                  <small>Sample campus check · {profile.campus}</small>
                </span>
              </div>
              <p>
                Simulate a campus check. No student records are requested. This
                preview only changes this browser and has no effect on your
                artist badge or releases.
              </p>
              {!status && (
                <button className="dashButton blackCC" onClick={toggle}>
                  {approved ? "Preview unverified" : "Simulate approval"}
                </button>
              )}
              {error && (
                <p role="alert">
                  Your profile changed. Return to My profile and try again.
                </p>
              )}
            </>
          ) : status ? (
            <ArtistBadge id={profile.artistId} />
          ) : (
            <ArtistRequest />
          )}
          <Link
            className="dashButton blackCC"
            href={status ? root : statusPath}
          >
            {status ? "Artist verification" : "View verification status"}
          </Link>
          <Link className="lineCC" href="/account/settings">
            Account settings ›
          </Link>
        </>
      )}
    </div>
  );
}
