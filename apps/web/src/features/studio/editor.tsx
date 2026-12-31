import { useState, useEffect, type FormEvent } from "react";
import { z } from "zod";
import { request } from "../../services/account";
import { uuid } from "../../lib/charts";
import { complete, revise, terms, type Terms, type Data } from "./model";
import { examples } from "./preview";

const types =
  "original clean explicit music_video lyric_video visualizer remaster sped_up slowed instrumental acoustic live remix cover re_recording freestyle re_release".split(
    " ",
  );
export function Editor({
  sample,
  name,
  data,
  fixture,
  busy,
  save,
  cancel,
}: {
  sample: boolean;
  name: string;
  data: Data;
  fixture: boolean;
  busy: boolean;
  save: (d: Data, review: boolean) => Promise<void>;
  cancel: () => void;
}) {
  const [credits, changeCredits] = useState(data.credits ?? []);
  const [collaborator, enter] = useState("");
  const [role, selectRole] = useState<"primary" | "featured">("featured");
  function addCredit() {
    const id = collaborator.trim().toLowerCase();
    if (!uuid.safeParse(id).success)
      return warn("Enter the artist ID from their public profile URL.");
    if (credits.some((c) => c.artist_id === id))
      return warn("This artist is already credited.");
    changeCredits([...credits, { artist_id: id, role }]);
    enter("");
    warn("");
  }
  const [options, set] = useState<Terms>(sample ? examples : []);
  const [error, warn] = useState("");
  const [art, setArt] = useState(data.artwork_id);
  const [uploading, wait] = useState(false);
  useEffect(() => {
    if (!sample)
      request("music/terms")
        .then((v) => set(terms.parse(v)))
        .catch(() =>
          warn(
            "Genres and languages are unavailable. You can still save a draft.",
          ),
        );
  }, [sample]);
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    if (collaborator.trim())
      return warn("Add or clear the collaborator before saving.");
    const d = { ...revise({ ...data, credits }, form), artwork_id: art };
    const review =
      (e.nativeEvent as SubmitEvent).submitter?.getAttribute("value") ===
      "review";
    if (!d.title) {
      warn("Enter a song title.");
      return;
    }
    if ((d.credits ?? []).filter((c) => c.role === "primary").length > 4)
      return warn("Use at most four additional primary artists.");
    if (review && !complete(d)) {
      warn(
        "Check genre, language, release date and copyright owner. Re-releases also need an original date.",
      );
      return;
    }
    if (
      (d.version_type === "clean" && d.explicit) ||
      (d.version_type === "explicit" && !d.explicit)
    ) {
      warn("Match the lyrics label to the version type.");
      return;
    }
    if (
      d.credits &&
      d.credits.filter((c) => c.role === "featured").length > 10
    ) {
      warn("Use at most ten featured artists.");
      return;
    }
    warn("");
    await save(d, review);
  }
  const [selection, choose] = useState({
    genre: data.genres?.[0] ?? "",
    language: data.languages?.[0] ?? "",
  });
  function picker(kind: "genre" | "language", value?: number) {
    const choices = options.filter((o) => !o.retired && o.kind === kind);
    return (
      <label>
        {kind === "genre" ? "Genre" : "Language"}
        <select
          name={kind}
          value={selection[kind]}
          onChange={(e) => choose({ ...selection, [kind]: e.target.value })}
        >
          <option value="">Select {kind}</option>
          {value && !choices.some((o) => o.id === value) && (
            <option value={value}>
              Current {kind} · {value}
            </option>
          )}
          {choices.map((o) => (
            <option key={o.id} value={o.id}>
              {o.name}
            </option>
          ))}
        </select>
      </label>
    );
  }
  async function upload(file: File) {
    if (
      file.size > 10485760 ||
      !["image/jpeg", "image/png", "image/webp"].includes(file.type)
    ) {
      warn("Choose a JPEG, PNG or WebP up to 10 MiB.");
      return;
    }
    wait(true);
    warn("");
    try {
      const image = await createImageBitmap(file);
      const valid =
        image.width === image.height &&
        image.width >= 1000 &&
        image.width <= 4096;
      image.close();
      if (!valid) {
        warn("Choose square artwork from 1000 to 4096 pixels.");
        return;
      }
      setArt(
        z.object({ id: uuid }).parse(await request("me/artwork", "POST", file))
          .id,
      );
    } catch {
      warn("Could not upload artwork. Check the image and try again.");
    } finally {
      wait(false);
    }
  }
  return (
    <form className="joinForm releaseBox" onSubmit={submit}>
      <h2>Song details</h2>
      <fieldset disabled={busy || uploading}>
        <label>
          Song title
          <input
            name="title"
            placeholder="Enter song title"
            required
            readOnly={fixture}
            maxLength={sample ? 80 : 150}
            defaultValue={data.title}
          />
        </label>
        <label>
          Primary artist
          <input readOnly value={name} />
        </label>
        <label>
          Featured artists (optional)
          <input
            name="features"
            placeholder="Separate names with commas"
            maxLength={160}
            defaultValue={data.credits
              ?.filter((c) => c.role === "featured" && c.name)
              .map((c) => c.name)
              .join(", ")}
          />
        </label>
        {!sample && (
          <fieldset>
            <legend>Registered collaborators</legend>
            <small>
              Copy the artist ID from their profile URL. Saving a new revision
              invites every listed collaborator again. Each must accept before
              submission.
            </small>
            {credits.map(
              (c, i) =>
                c.artist_id && (
                  <div key={c.artist_id}>
                    {c.role} ·{" "}
                    <a
                      href={"/artists/" + c.artist_id}
                      target="_blank"
                      rel="noreferrer"
                    >
                      {c.artist_id}
                    </a>
                    <button
                      type="button"
                      onClick={() =>
                        changeCredits(credits.filter((_, n) => n !== i))
                      }
                    >
                      Remove collaborator
                    </button>
                  </div>
                ),
            )}
            <label>
              Collaborator artist ID
              <input
                value={collaborator}
                onChange={(e) => enter(e.target.value)}
              />
            </label>
            <label>
              Credit role
              <select
                value={role}
                onChange={(e) =>
                  selectRole(
                    e.target.value === "primary" ? "primary" : "featured",
                  )
                }
              >
                <option value="featured">Featured</option>
                <option value="primary">Primary</option>
              </select>
            </label>
            <button type="button" onClick={addCredit}>
              Add collaborator
            </button>
          </fieldset>
        )}
        {picker("genre", data.genres?.[0])}
        {picker("language", data.languages?.[0])}
        <label>
          Release date
          <input type="date" name="date" defaultValue={data.release_date} />
        </label>
        <label>
          Lyrics
          <select
            name="explicit"
            defaultValue={data.explicit ? "Explicit" : "Clean"}
          >
            <option>Clean</option>
            <option>Explicit</option>
          </select>
        </label>
        <label>
          Version type
          <select name="type" defaultValue={data.version_type || "original"}>
            {types.map((t) => (
              <option key={t} value={t}>
                {t.replaceAll("_", " ")}
              </option>
            ))}
          </select>
        </label>
        <label>
          Original date for re-releases
          <input
            type="date"
            name="original"
            defaultValue={data.original_date}
          />
        </label>
        <label>
          Copyright owner
          <input
            name="copyright"
            defaultValue={data.copyright_owner ?? name}
            maxLength={200}
          />
        </label>
        <label>
          Description
          <textarea
            rows={3}
            name="description"
            defaultValue={data.description}
            maxLength={2000}
          />
        </label>
        {!sample && (
          <label>
            Artwork
            <input
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) upload(f);
                e.target.value = "";
              }}
            />
            <small>
              {uploading
                ? "Uploading…"
                : art
                  ? "Artwork attached. Save to keep changes."
                  : "Required for approval · Square, 1000–4096 px, up to 10 MiB"}
            </small>
          </label>
        )}
        {error && <p role="alert">{error}</p>}
        <button value="review">Review submission</button>
        <button className="secondary" value="draft">
          Save draft
        </button>
        <button type="button" className="textButton" onClick={cancel}>
          Cancel
        </button>
      </fieldset>
    </form>
  );
}
