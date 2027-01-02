"use client";
import { Loading } from "../../components/loading";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { ChevronDown, Heart, Mic2 } from "lucide-react";
import { Portrait } from "../../components/portrait";
import { campus } from "../charts/history";
import { artists } from "../charts/sample";
import { schools as examples } from "../campuses/sample";
import { fold } from "../discovery/catalogue";
import { followSamples } from "../discovery/library";
import {
  AccountError,
  request,
  schools,
  suggestions,
  toAccount,
} from "../../services/account";
import {
  blank,
  profileBody,
  type Account,
  type Draft,
  type Role,
  type School,
} from "./model";
import { saveDemo } from "./demo";

export function CampusPicker({
  sample,
  value,
  choose,
}: {
  sample: boolean;
  value: School | null;
  choose: (value: School | null) => void;
}) {
  const [q, search] = useState("");
  const [open, setOpen] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const [items, set] = useState<School[]>([]);
  const [cursor, page] = useState("");
  const [next, more] = useState("");
  const [status, say] = useState("");
  useEffect(() => {
    if (sample || !open) return;
    let active = true;
    const controller = new AbortController();
    say("Searching…");
    set([]);
    more("");
    const timer = setTimeout(async () => {
      try {
        const params = new URLSearchParams({ q, cursor });
        const result = schools.parse(
          await request(
            "institutions?" + params,
            "GET",
            undefined,
            AbortSignal.any([controller.signal, AbortSignal.timeout(8000)]),
          ),
        );
        if (active) {
          set(result.items);
          more(result.next_cursor);
          say("");
        }
      } catch {
        if (active) say("Campus search is unavailable. Try another search.");
      }
    }, 250);
    return () => {
      active = false;
      clearTimeout(timer);
      controller.abort();
    };
  }, [q, sample, open, cursor]);
  const rows = sample
    ? examples.filter((s) => fold(s.name + " " + s.initials).includes(fold(q)))
    : items;
  return (
    <div
      className="schoolPicker"
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}
      onKeyDown={(event) => {
        if (event.key === "Escape" && open) {
          event.preventDefault();
          input.current?.focus();
          setOpen(false);
        }
        if (event.key === "ArrowDown" || event.key === "ArrowUp") {
          event.preventDefault();
          setOpen(true);
          const buttons = Array.from(
            event.currentTarget.querySelectorAll("button"),
          );
          const index = buttons.indexOf(event.target as HTMLButtonElement);
          if (event.key === "ArrowDown") buttons[index + 1]?.focus();
          else (buttons[index - 1] ?? input.current)?.focus();
        }
      }}
    >
      <label>
        Campus
        <input
          ref={input}
          type="search"
          autoComplete="off"
          value={value?.initials ?? q}
          onFocus={(event) => {
            setOpen(true);
            if (value) event.target.select();
          }}
          onClick={() => setOpen(true)}
          maxLength={100}
          placeholder="Search by name or initials"
          aria-label="Search campuses"
          onChange={(e) => {
            if (value) choose(null);
            setOpen(true);
            search(e.target.value);
            page("");
          }}
        />
        <ChevronDown size={18} aria-hidden />
      </label>
      {open && (
        <div
          className="schoolList"
          role="group"
          aria-label="Campus results"
          onMouseDown={(event) => event.preventDefault()}
        >
          {status ? (
            <small role="status">{status}</small>
          ) : !rows.length ? (
            <small>No campuses found.</small>
          ) : (
            rows.map((s) => (
              <button
                type="button"
                className="secondary"
                key={s.id}
                onClick={() => {
                  choose(s);
                  search("");
                  page("");
                  input.current?.focus();
                  setOpen(false);
                }}
              >
                {s.initials}
                <small>{s.name}</small>
              </button>
            ))
          )}
          {next && (
            <button
              type="button"
              className="textButton"
              onClick={() => {
                input.current?.focus();
                page(next);
              }}
            >
              More campuses
            </button>
          )}
          {cursor && (
            <button
              type="button"
              className="textButton"
              onClick={() => {
                input.current?.focus();
                page("");
              }}
            >
              First page
            </button>
          )}
        </div>
      )}
    </div>
  );
}

export function Setup({
  demo,
  fan,
  cancel,
  complete,
}: {
  fan?: Account;
  cancel?: () => void;
  demo?: { phone?: string; email: string; google: boolean };
  complete?: (a: Account, message: string) => void;
}) {
  const router = useRouter();
  const [step, setStep] = useState(fan ? 1 : 0);
  const [role, select] = useState<Role>(fan ? "artist" : "fan");
  const [drafts, setDrafts] = useState<Record<Role, Draft>>({
    fan: blank(),
    artist: {
      ...blank(),
      name: fan?.name ?? "",
      school: fan?.campus
        ? { id: fan.campus, initials: "Current campus", name: "" }
        : null,
    },
  });
  const draft = drafts[role];
  const [error, warn] = useState("");
  const [busy, wait] = useState(false);
  const [options, suggest] = useState<{ id: string; name: string }[]>([]);
  const heading = useRef<HTMLHeadingElement>(null);
  const artist = role === "artist";
  function update(patch: Partial<Draft>) {
    setDrafts((prev) => ({ ...prev, [role]: { ...prev[role], ...patch } }));
  }
  useEffect(() => {
    heading.current?.focus();
    warn("");
  }, [step]);
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    warn("");
    if (!step) {
      setStep(1);
      return;
    }
    if (
      !draft.school ||
      draft.name.trim().length < 2 ||
      (artist && !draft.genre.trim())
    ) {
      warn("Choose a campus and complete your profile details.");
      return;
    }
    wait(true);
    try {
      if (step === 1) {
        if (!artist) {
          const id = draft.school.id;
          const list = demo
            ? artists.flatMap((name, i) =>
                campus(i) === id ? [{ id: String(i), name }] : [],
              )
            : (suggestions.safeParse(
                await request("institutions/" + id + "/highlights").catch(
                  () => null,
                ),
              ).data?.sections.directory ?? []);
          suggest(list);
          update({
            follows: draft.follows.filter((fid) =>
              list.some((item) => item.id === fid),
            ),
          });
        }
        setStep(2);
        return;
      }
      if (demo) {
        saveDemo({
          ...demo,
          active: true,
          name: draft.name.trim(),
          role,
          genre: draft.genre.trim(),
          bio: draft.bio.trim(),
          campus: draft.school.id,
        });
        if (!artist) followSamples(draft.follows);
        router.replace(artist ? "/account" : "/?campus=" + draft.school.id);
        return;
      }
      // Adding an artist to an existing fan account uses the shared owner version.
      const result = toAccount(
        await request(
          "me/profiles/" + role,
          artist ? "POST" : "PATCH",
          profileBody(role, draft, fan?.version ?? 0),
        ),
      );
      const follows = artist
        ? []
        : await Promise.allSettled(
            draft.follows.map((id) =>
              request("me/library/follow/artist/" + id, "PUT"),
            ),
          );
      complete?.(
        result,
        follows.some((r) => r.status === "rejected")
          ? "Your profile was saved. Some follows could not be saved."
          : "Your profile is ready.",
      );
    } catch (e) {
      warn(
        e instanceof AccountError
          ? e.message
          : "Could not confirm the save. Reload your account before trying again.",
      );
    } finally {
      wait(false);
    }
  }
  return (
    <form method="post" className="joinForm" onSubmit={submit}>
      <div className="steps">
        {step > (fan ? 1 : 0) && (
          <button
            disabled={busy}
            className="textButton"
            type="button"
            onClick={() => setStep(step - 1)}
          >
            ← Back
          </button>
        )}
        Step {fan ? step : step + 1} of {fan ? 2 : 3}
        <progress value={fan ? step : step + 1} max={fan ? 2 : 3} />
      </div>
      <h1 tabIndex={-1} ref={heading}>
        {step === 0
          ? "Find your sound."
          : step === 1
            ? "Your campus profile"
            : artist
              ? "Introduce yourself."
              : "Follow your favourites."}
      </h1>
      <fieldset disabled={busy}>
        {step === 0 ? (
          <>
            <p>How do you want to use CampusCharts?</p>
            {(["fan", "artist"] as const).map((key) => (
              <label key={key} className="pick">
                {key === "fan" ? <Heart /> : <Mic2 />}
                <strong>
                  {key === "fan" ? "I’m a fan" : "I’m an artist"}
                  <small>
                    {key === "fan"
                      ? "Discover artists and follow their rise."
                      : "Share your music and track your rank."}
                  </small>
                </strong>
                <input
                  type="radio"
                  name="role"
                  value={key}
                  checked={role === key}
                  onChange={() => select(key)}
                />
              </label>
            ))}
          </>
        ) : step === 1 ? (
          <>
            <p>
              {fan
                ? "Add a public artist profile to your account. Your username and campus are shared with your fan profile."
                : artist
                  ? "This is how fans will see you on the charts."
                  : "Choose your name and campus."}
            </p>
            <label>
              {artist ? "Stage name" : "Display name"}
              <input
                required
                name="name"
                readOnly={!!fan}
                minLength={2}
                maxLength={28}
                value={draft.name}
                onChange={(e) => update({ name: e.target.value })}
              />
            </label>
            <CampusPicker
              sample={!!demo}
              value={draft.school}
              choose={(school) => update({ school, follows: [] })}
            />
            {artist && (
              <label>
                Genre
                <input
                  required
                  name="genre"
                  placeholder="Afrobeats"
                  maxLength={24}
                  value={draft.genre}
                  onChange={(e) => update({ genre: e.target.value })}
                />
              </label>
            )}
          </>
        ) : artist ? (
          <>
            <p>
              {draft.name} · {draft.genre} · {draft.school?.initials}
            </p>
            <label>
              Bio (optional)
              <textarea
                name="bio"
                rows={4}
                maxLength={190}
                placeholder="Where did your music start?"
                value={draft.bio}
                onChange={(e) => update({ bio: e.target.value })}
              />
            </label>
          </>
        ) : (
          <>
            <p>
              {options.length
                ? "Meet artists from " +
                  draft.school?.initials +
                  ". Follow as many as you like, or skip this step."
                : "You can explore artists after setup."}
            </p>
            {options.map((item) => (
              <label key={item.id} className="pick">
                {demo && <Portrait tile={Number(item.id)} />}
                <strong>{item.name}</strong>
                <input
                  type="checkbox"
                  checked={draft.follows.includes(item.id)}
                  onChange={(e) =>
                    update({
                      follows: e.target.checked
                        ? [...draft.follows, item.id]
                        : draft.follows.filter((i) => i !== item.id),
                    })
                  }
                />
              </label>
            ))}
          </>
        )}
        {busy && <Loading label="Please wait…" overlay />}
        <button className="primary">
          {busy
            ? "Please wait…"
            : step !== 2
              ? "Continue"
              : demo && !artist
                ? "See my campus chart"
                : artist
                  ? "Open my artist account"
                  : "Create fan profile"}{" "}
          →
        </button>
      </fieldset>
      {cancel && (
        <button
          type="button"
          disabled={busy}
          className="textButton"
          onClick={cancel}
        >
          Cancel artist setup
        </button>
      )}
      {error && <p role="alert">{error}</p>}
    </form>
  );
}
