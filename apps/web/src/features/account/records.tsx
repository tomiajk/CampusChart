import { Loading } from "../../components/loading";
import { Scene } from "../../components/scene";
import { useState, useEffect } from "react";
import { z } from "zod";
import { date, uuid } from "../../lib/charts";
import { request } from "../../services/account";

const awards = z.object({
  history_count: z.number().int().nonnegative(),
  items: z
    .array(
      z.object({
        id: z.string().regex(/^[1-9]\d*$/),
        code: z.string(),
        subject: z.enum(["fan", "artist", "song"]),
        subject_id: uuid,
        earned_at: z.iso.datetime({ offset: true }),
        revoked_at: z.iso.datetime({ offset: true }).nullable(),
        slot: z.number().int().min(1).max(3).nullable(),
      }),
    )
    .max(50),
});
const activity = z
  .array(
    z.object({
      id: z.string().regex(/^[1-9]\d*$/),
      name: z.string().nullable(),
      provider: z.string().nullable(),
      occurred_at: z.iso.datetime({ offset: true }),
    }),
  )
  .max(50);

function Timeline({ artistId }: { artistId?: string }) {
  const [offset, move] = useState(0);
  const [revision, refresh] = useState(0);
  const [data, set] = useState<z.infer<typeof awards> | null>();
  const [busy, wait] = useState(false);
  const [message, say] = useState("");
  useEffect(() => {
    let current = true;
    set(undefined);
    request("me/badges?offset=" + offset)
      .then((raw) => {
        if (current) set(awards.parse(raw));
      })
      .catch(() => {
        if (current) set(null);
      });
    return () => {
      current = false;
    };
  }, [offset, revision]);
  async function pin(id: string, slot: number) {
    wait(true);
    say("");
    try {
      if (
        (await request("me/badges/pins/" + slot, "PUT", { award_id: id })) !==
        null
      )
        throw Error();
      say(id ? "Medal pinned." : "Pin removed.");
      refresh((n) => n + 1);
    } catch {
      say("Could not change this pin. Reload your medals and try again.");
    } finally {
      wait(false);
    }
  }
  return (
    <>
      <p>
        Only you can see this timeline. Pinned artist medals may appear on your
        public profile.
      </p>
      {message && <p role="status">{message}</p>}
      {!data ? (
        <p>{data === null ? "Medals unavailable." : <Loading />}</p>
      ) : (
        <>
          {!data.items.length && <Scene compact kind="charts" title="No medals here yet." />}
          {data.items.map((a) => (
            <div key={a.id} className="card">
              <strong>{a.code.replaceAll("_", " ")}</strong>
              <small>
                {a.subject} · {date(a.earned_at)}
                {a.revoked_at ? " · Revoked" : ""}
              </small>
              {a.subject === "artist" &&
                a.subject_id === artistId &&
                !a.revoked_at &&
                (a.slot ? (
                  <button
                    className="dashButton"
                    disabled={busy}
                    onClick={() => pin("", a.slot!)}
                  >
                    Remove pin {a.slot}
                  </button>
                ) : (
                  <form
                    onSubmit={(event) => {
                      event.preventDefault();
                      const slot = Number(
                        new FormData(event.currentTarget).get("slot"),
                      );
                      void pin(a.id, slot);
                    }}
                  >
                    <label>
                      Profile slot (replaces any current pin)
                      <select name="slot" disabled={busy}>
                        {[1, 2, 3].map((n) => (
                          <option key={n}>{n}</option>
                        ))}
                      </select>
                    </label>
                    <button className="dashButton" disabled={busy}>
                      Pin medal
                    </button>
                  </form>
                ))}
            </div>
          ))}
          {offset > 0 && (
            <button disabled={busy} onClick={() => move(offset - 50)}>
              Previous medals
            </button>
          )}
          {offset + 50 < data.history_count && (
            <button disabled={busy} onClick={() => move(offset + 50)}>
              Next medals
            </button>
          )}
        </>
      )}
    </>
  );
}

function Activity() {
  const [kind, choose] = useState("view");
  const [busy, wait] = useState(false);
  const [error, warn] = useState("");
  async function forget(id: string) {
    wait(true);
    warn("");
    try {
      await request("me/history/" + kind + "/" + id, "DELETE");
      set((items) => items?.filter((row) => row.id !== id));
    } catch {
      warn("Could not remove this entry. Try again.");
    } finally {
      wait(false);
    }
  }
  async function clear() {
    if (
      !confirm("Clear this activity history? Your library will stay unchanged.")
    )
      return;
    wait(true);
    try {
      await request("me/history/" + kind, "DELETE");
      set([]);
      warn("");
    } catch {
      warn("Could not clear activity. Try again.");
    } finally {
      wait(false);
    }
  }
  const [rows, set] = useState<z.infer<typeof activity> | null>();
  useEffect(() => {
    let current = true;
    set(undefined);
    request("me/history/" + kind)
      .then((raw) => {
        if (current) set(activity.parse(raw));
      })
      .catch(() => {
        if (current) set(null);
      });
    return () => {
      current = false;
    };
  }, [kind]);
  return (
    <>
      <label>
        Activity type
        <select
          disabled={busy}
          value={kind}
          onChange={(e) => {
            warn("");
            choose(e.target.value);
          }}
        >
          <option value="view">Recent views</option>
          <option value="outbound">Music links opened</option>
        </select>
      </label>
      {!!rows?.length && (
        <button className="dashButton" disabled={busy} onClick={clear}>
          Clear this history
        </button>
      )}
      {error && <p role="alert">{error}</p>}
      <p>Up to 50 recent actions. Opening a link does not confirm a play.</p>
      {!rows ? (
        <p>{rows === null ? "Activity unavailable." : <Loading />}</p>
      ) : !rows.length ? (
        <Scene compact kind="following" title="No recent activity." />
      ) : (
        rows.map((row) => (
          <p key={row.id}>
            {row.name || "Unavailable"}
            {row.provider && " · " + row.provider}
            <small>{date(row.occurred_at)}</small>
            <button
              className="textButton"
              disabled={busy}
              onClick={() => forget(row.id)}
            >
              Remove entry
            </button>
          </p>
        ))
      )}
    </>
  );
}

export function PrivateRecords({ artistId }: { artistId?: string }) {
  const [open, show] = useState("");
  return (
    <div>
      {["My medals", "My activity"].map((label) => (
        <div key={label}>
          <button
            className="lineCC"
            aria-expanded={open === label}
            onClick={() => show(open === label ? "" : label)}
          >
            {label}
          </button>
          {open === label &&
            (label === "My medals" ? (
              <Timeline artistId={artistId} />
            ) : (
              <Activity />
            ))}
        </div>
      ))}
    </div>
  );
}
