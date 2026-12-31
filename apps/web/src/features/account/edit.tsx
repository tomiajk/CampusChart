import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { z } from "zod";
import { uuid } from "../../lib/charts";
import { request, AccountError, toAccount } from "../../services/account";
import { getDemo, saveDemo } from "./demo";
import { account, editBody, type Account, type School } from "./model";
import { CampusPicker } from "./setup";
import { Bar, Avatar } from "./dashboard";
import { Drafts } from "./media";
import { Crop } from "./crop";

export function Edit({
  profile: p,
  sample,
}: {
  profile: Account;
  sample: boolean;
}) {
  const [mediaEnabled, enableMedia] = useState(sample);
  useEffect(() => {
    if (sample) return;
    const controller = new AbortController();
    request("capabilities", "GET", undefined, controller.signal)
      .then((raw) => {
        const { capabilities } = z
          .object({ capabilities: z.array(z.string()) })
          .parse(raw);
        if (!controller.signal.aborted)
          enableMedia(capabilities.includes("profiles.media"));
      })
      .catch(() => {
        if (!controller.signal.aborted)
          warn("Image uploads unavailable. Reload to try again.");
      });
    return () => controller.abort();
  }, [sample]);
  const artist = p.role === "artist";
  const router = useRouter();
  const [school, choose] = useState<School | null>(
    p.campus
      ? {
          id: p.campus,
          name: "",
          initials: sample ? p.campus : "Current campus",
        }
      : null,
  );
  const [owner] = useState(() => (sample ? getDemo()?.email : undefined));
  const [draft, set] = useState(p);
  const [framing, frame] = useState<"photo" | "cover">();
  const [busy, wait] = useState(false);
  const [error, warn] = useState("");
  const [uploads, stage] = useState<
    Partial<Record<"photo" | "cover", File | string | null>>
  >({});
  async function select(k: "photo" | "cover", file?: File) {
    frame(undefined);
    warn("");
    if (!file) {
      stage({ ...uploads, [k]: null });
      set({ ...draft, [k]: undefined });
      return;
    }
    if (
      !["image/png", "image/jpeg", "image/webp"].includes(file.type) ||
      file.size > (sample ? 1 : k === "photo" ? 5 : 10) * 1048576
    ) {
      warn("Choose a smaller JPEG, PNG or WebP image.");
      return;
    }
    wait(true);
    const reader = new FileReader();
    reader.onload = () => {
      stage({ ...uploads, [k]: file });
      set({ ...draft, [k]: String(reader.result) });
    };
    reader.onerror = () => warn("Cannot read this image.");
    reader.onloadend = () => wait(false);
    reader.readAsDataURL(file);
  }
  const [epoch, refresh] = useState(0);
  async function send(k: "photo" | "cover", file: File) {
    wait(true);
    warn("");
    try {
      await request(
        "me/media?kind=" + (k === "photo" ? "artist" : "cover"),
        "POST",
        file,
      );
      stage({ ...uploads, [k]: undefined });
      set({ ...draft, [k]: p[k] });
      refresh((n) => n + 1);
    } catch {
      warn("Upload failed. Check the image and try again.");
    } finally {
      wait(false);
    }
  }
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (framing) {
      warn("Apply or cancel the crop before saving.");
      return;
    }
    const next = {
      ...draft,
      name: draft.name.trim(),
      genre: draft.genre.trim(),
      bio: draft.bio.trim(),
      campus: school?.id ?? "",
    };
    if (
      next.name.length < 2 ||
      (!school && (!artist || sample)) ||
      (artist && !next.genre)
    ) {
      warn("Complete the required profile details.");
      return;
    }
    wait(true);
    warn("");
    try {
      if (sample) {
        const saved = getDemo();
        if (!saved?.active || saved.role !== p.role || saved.email !== owner)
          throw Error();
        saveDemo({
          ...saved,
          ...account.parse(next),
          alerts: saved.alerts,
          alternate: saved.alternate,
        });
      } else {
        const media: Record<string, string> = {};
        for (const k of ["photo", "cover"] as const) {
          const file = uploads[k];
          if (file === undefined) continue;
          if (typeof file === "string") {
            media[k === "photo" ? "picture_id" : "cover_id"] = file;
            continue;
          }
          if (artist && file) {
            wait(false);
            warn("Send new images for review before saving.");
            return;
          }
          media[k === "cover" ? "cover_id" : "picture_id"] = file
            ? z
                .object({ id: uuid })
                .parse(
                  await request(
                    "me/media?kind=" + (k === "cover" ? k : p.role),
                    "POST",
                    file,
                  ),
                ).id
            : "";
        }
        toAccount(
          await request("me/profiles/" + p.role, "PATCH", {
            ...editBody(p, next),
            ...media,
          }),
        );
      }
      router.replace("/account");
    } catch (err) {
      warn(
        err instanceof AccountError
          ? err.message
          : "Could not save your profile. Reload and try again.",
      );
      wait(false);
    }
  }
  return (
    <div className="narrowCC">
      <Bar title="Edit profile" />
      <form className="joinForm" onSubmit={submit}>
        <fieldset disabled={busy}>
          {mediaEnabled && !sample && (
            <>
              {artist && (
                <p>
                  Send images for review. Once approved, choose them here and
                  save changes to publish.
                </p>
              )}
              <Drafts
                key={epoch}
                role={artist ? "artist" : "fan"}
                cancel={(id) => {
                  for (const k of ["photo", "cover"] as const)
                    if (uploads[k] === id) {
                      stage((current) => ({ ...current, [k]: undefined }));
                      set((current) => ({ ...current, [k]: p[k] }));
                    }
                }}
                choose={(k, id) => {
                  stage({ ...uploads, [k]: id });
                  set({ ...draft, [k]: "/v1/me/media/" + id });
                  frame(undefined);
                }}
              />
            </>
          )}
          <Avatar p={draft} />
          {mediaEnabled &&
            (["photo", "cover"] as const).map((k) =>
              k === "cover" && !artist ? null : (
                <div key={k}>
                  {k === "cover" && draft.cover && (
                    <img
                      alt="Cover preview"
                      className="coverCC"
                      src={draft.cover}
                    />
                  )}
                  <label>
                    {k === "photo" ? "Profile photo" : "Cover image"}
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) select(k, f);
                        e.target.value = "";
                      }}
                    />
                  </label>
                  <small>
                    JPEG, PNG or WebP · {sample ? 1 : k === "photo" ? 5 : 10}{" "}
                    MiB maximum
                  </small>
                  {artist &&
                    !sample &&
                    !framing &&
                    uploads[k] instanceof File && (
                      <button
                        type="button"
                        onClick={() => {
                          const file = uploads[k];
                          if (file instanceof File) void send(k, file);
                        }}
                      >
                        Send {k} for review
                      </button>
                    )}
                  {uploads[k] instanceof File &&
                    draft[k] &&
                    (framing === k ? (
                      <>
                        <Crop
                          kind={k}
                          src={draft[k]!}
                          apply={(file) => select(k, file)}
                        />
                        <button
                          type="button"
                          className="textButton"
                          onClick={() => {
                            frame(undefined);
                            warn("");
                          }}
                        >
                          Cancel crop
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        className="textButton"
                        onClick={() => frame(k)}
                      >
                        Crop {k}
                      </button>
                    ))}
                  {draft[k] && (
                    <button
                      className="textButton"
                      type="button"
                      onClick={() => select(k)}
                    >
                      Remove {k}
                    </button>
                  )}
                </div>
              ),
            )}
          <label>
            {artist ? "Stage name" : "Display name"}
            <input
              required
              name="name"
              minLength={2}
              maxLength={sample ? 28 : 40}
              value={draft.name}
              onChange={(e) => set({ ...draft, name: e.target.value })}
            />
          </label>
          {artist && !sample ? (
            <p>
              To transfer your artist campus, open Campus membership in
              Settings.
            </p>
          ) : (
            <CampusPicker sample={sample} value={school} choose={choose} />
          )}
          {artist ? (
            <label>
              Genre
              <input
                required
                name="genre"
                maxLength={sample ? 24 : 80}
                value={draft.genre}
                onChange={(e) => set({ ...draft, genre: e.target.value })}
              />
            </label>
          ) : (
            sample && (
              <label>
                Campus status
                <select
                  value={draft.status || ""}
                  onChange={(e) => set({ ...draft, status: e.target.value })}
                >
                  <option value="">Not specified</option>
                  <option>Student</option>
                  <option>Alumni</option>
                </select>
              </label>
            )
          )}
          <label>
            About me
            <textarea
              name="bio"
              rows={5}
              maxLength={sample ? 190 : 500}
              value={draft.bio}
              onChange={(e) => set({ ...draft, bio: e.target.value })}
            />
          </label>
          {error && <p role="alert">{error}</p>}
          <button>Save changes</button>
          <Link href="/account">Cancel</Link>
        </fieldset>
      </form>
    </div>
  );
}
