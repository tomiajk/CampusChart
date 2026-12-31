import { useEffect, useState } from "react";
import Link from "next/link";
import { z } from "zod";
import { uuid } from "../../lib/charts";
import { request, AccountError } from "../../services/account";
import { version } from "./model";

const invitation = version.extend({
  artist: uuid,
  role: z.enum(["primary", "featured"]),
  title: z.string().nullish(),
  expires: z.string(),
});
type Invitation = z.infer<typeof invitation>;
export function Invitations() {
  const [items, show] = useState<Invitation[]>([]);
  const [offset, move] = useState(0);
  const [epoch, reload] = useState(0);
  const [busy, wait] = useState(true);
  const [message, say] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    wait(true);
    show([]);
    request(
      "me/music-invitations?offset=" + offset,
      "GET",
      undefined,
      controller.signal,
    )
      .then((raw) => {
        if (!controller.signal.aborted) show(z.array(invitation).parse(raw));
      })
      .catch(() => {
        if (!controller.signal.aborted)
          say("Could not load invitations. Refresh to try again.");
      })
      .finally(() => {
        if (!controller.signal.aborted) wait(false);
      });
    return () => controller.abort();
  }, [offset, epoch]);
  async function answer(item: Invitation, accept: boolean) {
    wait(true);
    say("");
    try {
      await request("me/music-invitations/" + item.id, "POST", {
        version: item.version,
        accept,
      });
      say(accept ? "Credit accepted." : "Credit declined.");
    } catch (error) {
      say(
        error instanceof AccountError && [404, 409].includes(error.status)
          ? "Invitation changed or expired. Review the current list."
          : "Could not confirm your answer. Check the current list.",
      );
    } finally {
      move(0);
      reload((n) => n + 1);
    }
  }
  return (
    <section className="joinForm">
      <h2>Credit invitations</h2>
      <button
        disabled={busy}
        onClick={() => {
          say("");
          move(0);
          reload((n) => n + 1);
        }}
      >
        Refresh invitations
      </button>
      {message && <p role="status">{message}</p>}
      {!busy && !message && !items.length && <p>No pending invitations.</p>}
      {items.map((item) => (
        <article key={item.id}>
          <h3>{item.title || "Untitled song"}</h3>
          <p>
            {item.role === "primary" ? "Primary" : "Featured"} artist ·{" "}
            <Link href={"/artists/" + item.artist}>View inviting artist</Link>
          </p>
          <p>
            Respond by{" "}
            <time dateTime={item.expires}>
              {new Date(item.expires).toLocaleString()}
            </time>
            . Acceptance allows this revision to list you publicly.
          </p>
          <button disabled={busy} onClick={() => answer(item, true)}>
            Accept credit
          </button>
          <button disabled={busy} onClick={() => answer(item, false)}>
            Decline credit
          </button>
        </article>
      ))}
      {offset > 0 && (
        <button disabled={busy} onClick={() => move(offset - 50)}>
          Previous invitations
        </button>
      )}
      {items.length === 50 && (
        <button disabled={busy} onClick={() => move(offset + 50)}>
          Next invitations
        </button>
      )}
    </section>
  );
}
