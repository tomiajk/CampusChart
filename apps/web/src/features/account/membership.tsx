import { useState, useEffect } from "react";
import { z } from "zod";
import { request, AccountError } from "../../services/account";
import { CampusPicker } from "./setup";
import type { Account, School } from "./model";

export function Membership({
  profile,
  update,
}: {
  profile: Account;
  update: (profile: Account) => void;
}) {
  const [school, choose] = useState<School | null>(null);
  const [busy, wait] = useState(false);
  const [message, say] = useState("");
  const [open, setOpen] = useState(false);
  const [current, showCurrent] = useState("");
  const [flags, set] = useState<string[]>([]);
  useEffect(() => {
    const controller = new AbortController();
    request("capabilities", "GET", undefined, controller.signal)
      .then((value) =>
        set(
          z.object({ capabilities: z.array(z.string()) }).parse(value)
            .capabilities,
        ),
      )
      .catch(() => {});
    return () => controller.abort();
  }, []);
  const campus = profile.inactiveSince
    ? profile.inactiveCampus
    : profile.campus;
  useEffect(() => {
    if (!open || !campus || !flags.includes("institutions.directory")) return;
    const controller = new AbortController();
    showCurrent("");
    request(
      "institutions/" + encodeURIComponent(campus),
      "GET",
      undefined,
      controller.signal,
    )
      .then((value) => {
        if (!controller.signal.aborted)
          showCurrent(z.object({ name: z.string() }).parse(value).name);
      })
      .catch(() => {
        if (!controller.signal.aborted)
          showCurrent("Unavailable in the directory");
      });
    return () => controller.abort();
  }, [open, campus, flags]);
  if (!flags.includes("institutions.membership")) return null;
  async function submit(fields: FormData) {
    if (busy) return;
    wait(true);
    say("");
    try {
      if (fields.has("name")) {
        await request("me/institution-requests", "POST", {
          name: fields.get("name"),
          state: fields.get("state"),
        });
        say("Request received. Your current campus has not changed.");
      } else if (school) {
        const result = await request("me/transfers", "POST", {
          institution_id: school.id,
          version: profile.version,
        });
        const { version } = z
          .object({ version: z.number().int() })
          .parse(result);
        update({
          ...profile,
          version,
          ...(profile.inactiveSince
            ? { inactiveCampus: school.id }
            : { campus: school.id }),
        });
        choose(null);
        say("Artist campus changed to " + school.name + ".");
      }
    } catch (e) {
      say(
        e instanceof AccountError && e.status === 409
          ? "Transfers require a different campus and 90 days since joining or transferring. Reload settings if your profile changed."
          : e instanceof AccountError
            ? e.message
            : "Could not save your change.",
      );
    } finally {
      wait(false);
    }
  }
  return (
    <details onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>Campus membership</summary>
      {current && (
        <p>
          {profile.role === "artist" || profile.inactiveSince
            ? "Artist campus"
            : "Fan campus"}{" "}
          · {current}
        </p>
      )}
      {(profile.role === "artist" || profile.inactiveSince) &&
        flags.includes("institutions.directory") && (
          <form
            className="joinForm"
            onSubmit={(e) => {
              e.preventDefault();
              void submit(new FormData(e.currentTarget));
            }}
          >
            <h3>Transfer artist campus</h3>
            <p>
              Choose a different institution after 90 days. This clears your
              artist department and leaves your fan affiliation unchanged.
            </p>
            {profile.inactiveSince && (
              <p>
                Inactive artists can transfer only if their current institution
                has retired.
              </p>
            )}
            <CampusPicker sample={false} value={school} choose={choose} />
            {school && <p>Transfer to {school.name}</p>}
            <button disabled={busy || !school || school.id === campus}>
              Confirm transfer
            </button>
          </form>
        )}
      <form
        className="joinForm"
        onSubmit={(e) => {
          e.preventDefault();
          void submit(new FormData(e.currentTarget));
        }}
      >
        <h3>Missing a campus?</h3>
        <label>
          Institution name
          <input name="name" required maxLength={180} />
        </label>
        <label>
          State
          <input name="state" required maxLength={180} />
        </label>
        <button disabled={busy}>Request institution</button>
      </form>
      <p role="status">{message}</p>
    </details>
  );
}
