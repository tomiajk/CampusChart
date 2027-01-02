import { Loading } from "../../components/loading";
import {
  Library as StudioLibrary,
  PublicReleases,
  root,
} from "../studio/library";
import { Scene } from "../../components/scene";
import { Recap, Goals } from "./summary";
import { PrivateRecords } from "./records";
import { campus } from "../charts/history";
import Link from "next/link";
import {
  School,
  Music2,
  LayoutDashboard,
  ArrowLeft,
  Settings,
  Pencil,
  Heart,
  Bookmark,
  Star,
  UserRound,
} from "lucide-react";
import { useState, useEffect, type ReactNode } from "react";
import { z } from "zod";
import { request } from "../../services/account";
import { uuid } from "../../lib/charts";
import { artists, songs } from "../charts/sample";
import { useCollection } from "../discovery/library";
import { account, type Account } from "./model";
import { getDemo, saveDemo } from "./demo";
import { Portrait } from "../../components/portrait";
import { VerificationLink } from "./verification-link";

export function AdminDashboardLink() {
  const [allowed, setAllowed] = useState(false);
  useEffect(() => {
    let active = true;
    let sequence = 0;
    async function check() {
      const current = ++sequence;
      try {
        const data = z
          .object({ dashboard_access: z.boolean() })
          .parse(await request("me/staff-preparation"));
        if (active && sequence === current) setAllowed(data.dashboard_access);
      } catch {
        if (active && sequence === current) setAllowed(false);
      }
    }
    void check();
    window.addEventListener("focus", check);
    return () => {
      active = false;
      window.removeEventListener("focus", check);
    };
  }, []);
  return allowed ? (
    <Link className="lineCC" href="/staff/admin" prefetch={false}>
      <LayoutDashboard aria-hidden />
      <span>Admin Dashboard</span>›
    </Link>
  ) : null;
}

export function Bar({ title }: { title: string }) {
  const home = title === "My profile";
  return (
    <div className="profileBar">
      <Link
        aria-label={home ? "Browse charts" : "My profile"}
        href={home ? "/" : "/account"}
      >
        <ArrowLeft />
      </Link>
      <strong>{title}</strong>
      {home ? (
        <Link href="/account/settings" aria-label="Settings">
          <Settings />
        </Link>
      ) : (
        <span />
      )}
    </div>
  );
}
export function Avatar({ p }: { p: Account }) {
  return (
    <div className="avatarCC">
      {p.photo ? (
        <img alt="" src={p.photo} />
      ) : p.role === "artist" && !p.version ? (
        <Portrait tile={0} />
      ) : (
        p.name
          .trim()
          .split(/\s+/)
          .slice(0, 2)
          .map((x) => x[0])
          .join("")
          .toUpperCase()
      )}
    </div>
  );
}
const entries = artists.flatMap((name, i) => [
  { name, key: i + ".artist", id: "sample-" + i, type: "artist" },
  ...songs[i].map((name, j) => ({
    name,
    key: i + "." + j,
    id: "sample-" + i + (j ? "-" + j : ""),
    type: "song",
  })),
]);
const groups = [
  ["Saved songs", "save", "song", Bookmark, 1],
  ["Favourite artists", "favourite", "artist", Star, 1],
  ["Liked songs", "like", "song", Heart, 2],
  ["Liked artists", "like", "artist", UserRound, 2],
  ["Following", "follow", "artist", UserRound, 4],
] as const;
const page = z.object({
  items: z.array(
    z.object({ id: uuid, name: z.string().nullable(), available: z.boolean() }),
  ),
  next_cursor: z.string(),
});
// Keep the opaque cursor in this tab's memory only. Refreshing the page
// starts a new library visit, and the API always rechecks ownership.
let lastVisit: { owner: string; index: number; cursor: string } | undefined;
function Library({ sample, owner }: { sample: boolean; owner: string }) {
  const state = useCollection(sample ? entries.map((e) => e.key) : []);
  const [index, pick] = useState(-1);
  const [selected, select] = useState<string[] | null>(null);
  const [busy, wait] = useState(false);
  const [message, say] = useState("");
  const [revision, refresh] = useState(0);
  const [cursor, more] = useState("");
  const [result, set] = useState<z.infer<typeof page> | null>();
  useEffect(() => {
    if (location.hash !== "#library" || lastVisit?.owner !== owner) return;
    pick(lastVisit.index);
    more(lastVisit.cursor);
    document.getElementById("library")?.focus();
  }, [owner]);
  const group = groups[index];
  useEffect(() => {
    if (sample || !group) return;
    let active = true;
    const params = new URLSearchParams({
      action: group[1],
      type: group[2],
      cursor,
    });
    request("me/library?" + params)
      .then((data) => {
        if (active) set(page.parse(data));
      })
      .catch(() => {
        if (active) set(null);
      });
    return () => {
      active = false;
    };
  }, [sample, group, cursor, revision]);
  async function remove() {
    if (!selected?.length || !group || busy) return;
    if (
      !confirm(
        "Remove " +
          selected.length +
          " from " +
          group[0] +
          "? Other collections will stay unchanged.",
      )
    )
      return;
    wait(true);
    say("");
    try {
      await request("me/library/remove", "POST", {
        confirm: true,
        items: selected.map((id) => ({ action: group[1], type: group[2], id })),
      });
      say("Removed " + selected.length + " from " + group[0] + ".");
      select(null);
      more("");
      set(undefined);
      refresh((n) => n + 1);
    } catch {
      say("Could not confirm removal. Reopen the collection to check.");
    } finally {
      wait(false);
    }
  }
  const collections = groups.map((g) =>
    entries.filter((e, i) => e.type === g[2] && Number(state[i]) & g[4]),
  );
  function open(i: number, next = "") {
    select(null);
    say("");
    pick(i);
    more(next);
    set(undefined);
  }
  const rows = sample
    ? collections[index]?.map((e) => ({ ...e, available: true }))
    : result?.items;
  return (
    <>
      <Recap
        preview={
          sample
            ? {
                saves: collections[0].length,
                favourites: collections[1].length,
                likes: collections[2].length + collections[3].length,
                follows: collections[4].length,
              }
            : undefined
        }
      />
      <h2 id="library" tabIndex={-1}>
        My library
      </h2>
      <div className="collectionCC">
        {groups.map(([label, , , Icon], i) => (
          <button
            key={label}
            disabled={busy}
            aria-pressed={i === index}
            onClick={() => open(i === index ? -1 : i)}
          >
            <Icon size={20} />
            <span>
              {label}
              <small>
                {sample
                  ? collections[i].length +
                    " " +
                    (collections[i].length === 1 ? "item" : "items")
                  : "View collection"}
              </small>
            </span>
          </button>
        ))}
      </div>
      {group && (
        <section aria-live="polite">
          <h2>{group[0]}</h2>
          {message && <p role="status">{message}</p>}
          {!sample && !!rows?.length && !selected && (
            <button className="dashButton" onClick={() => select([])}>
              Select items
            </button>
          )}
          {!rows ? (
            result === null ? (
              <p>
                Collection unavailable.{" "}
                <button
                  className="dashButton"
                  onClick={() => {
                    set(undefined);
                    refresh((n) => n + 1);
                  }}
                >
                  Retry collection
                </button>
              </p>
            ) : (
              <Loading label="Loading…" />
            )
          ) : selected ? (
            <fieldset disabled={busy} className="joinForm">
              <legend>Choose up to 30 items</legend>
              {rows.map((row, i) => (
                <label className="pick" key={row.id}>
                  <input
                    type="checkbox"
                    checked={selected.includes(row.id)}
                    disabled={
                      selected.length >= 30 && !selected.includes(row.id)
                    }
                    onChange={(e) =>
                      select(
                        e.target.checked
                          ? [...selected, row.id]
                          : selected.filter((id) => id !== row.id),
                      )
                    }
                  />
                  {row.name || "Unavailable item " + (i + 1)}
                </label>
              ))}
              <button disabled={!selected.length} onClick={remove}>
                Remove selected ({selected.length})
              </button>
              <button className="textButton" onClick={() => select(null)}>
                Cancel selection
              </button>
            </fieldset>
          ) : rows.length ? (
            rows.map((e) =>
              e.available ? (
                <Link
                  key={e.id}
                  className="lineCC"
                  href={"/" + group[2] + "s/" + e.id + "?from=%2Faccount"}
                  onNavigate={() => {
                    lastVisit = { owner, index, cursor };
                  }}
                >
                  {e.name} ↗
                </Link>
              ) : (
                <p key={e.id}>Unavailable</p>
              ),
            )
          ) : (
            <Scene compact kind="following" title="Nothing here yet." />
          )}
          {!selected && cursor && (
            <button className="dashButton" onClick={() => open(index)}>
              First page
            </button>
          )}
          {!selected && result?.next_cursor && (
            <button
              className="dashButton"
              onClick={() => open(index, result.next_cursor)}
            >
              Next page
            </button>
          )}
        </section>
      )}
      <Goals
        preview={
          sample
            ? [
                collections[0].length,
                collections[1].length,
                new Set(
                  collections[4].map((e) =>
                    campus(Number(e.key.split(".")[0])),
                  ),
                ).size,
                collections[2].length,
              ]
            : undefined
        }
      />
    </>
  );
}
function Music({ sample, id }: { sample: boolean; id?: string }) {
  return (
    <>
      <Link className="lineCC" href={root}>
        Artist studio ↗
      </Link>
      <StudioLibrary sample={sample} />
      {sample ? (
        <>
          <h2>Artist stats</h2>
          <div className="collectionCC">
            <b>1,840 followers</b>
            <b>
              {getDemo()?.studio?.filter((s) => s.approved && !s.archived)
                .length ?? songs[0].length}{" "}
              songs
            </b>
          </div>
        </>
      ) : null}
      {id && (
        <Link className="lineCC" href={"/artists/" + id + "/medals"}>
          Medal collection ↗
        </Link>
      )}
    </>
  );
}
export function Dashboard({
  profile: p,
  sample,
  update,
  children,
}: {
  profile: Account;
  sample: boolean;
  update: (value: Account) => void;
  children: ReactNode;
}) {
  const [preview, show] = useState(false);
  const artist = p.role === "artist",
    id = sample ? "sample-0" : p.artistId;
  function switchRole() {
    const saved = getDemo();
    if (!saved?.active) return;
    const next: Account = saved.alternate ?? {
      name: artist ? p.name : "Kayo",
      role: artist ? "fan" : "artist",
      campus: p.campus,
      genre: artist ? "" : "Afrofusion",
      bio: "",
    };
    saveDemo({
      ...next,
      alternate: account.parse(p),
      active: true,
      email: saved.email,
      google: saved.google,
      alerts: saved.alerts,
      inboxes: saved.inboxes,
      cases: saved.cases,
      phone: saved.phone,
    });
    update(next);
  }
  return (
    <>
      <Bar title="My profile" />
      <div className="profileGrid">
        <section className="identityPanel">
          <div className="profileBackdrop" aria-hidden="true">
            {artist && p.cover ? <img src={p.cover} alt="" /> : (
              <div className="profileGrooves" />
            )}
          </div>
          <div className="whoCC identityCC">
            <Avatar p={p} />
            <div>
              <h1>{p.name}</h1>
              <p>
                {p.campus && (
                  <Link href={"/campuses/" + p.campus}>
                    <School size={15} aria-hidden />{sample ? p.campus : "Campus"}
                  </Link>
                )}
                <span><Music2 size={14} aria-hidden />{artist ? p.genre || "Artist" : p.status || "Fan"}</span>
              </p>
            </div>
          </div>
          {p.bio && <p className="bioCC">{p.bio}</p>}
          <div className="actionsCC">
            <Link className="dashButton blackCC" href="/account/edit">
              <Pencil size={15} /> Edit profile
            </Link>
            {artist && sample ? (
              <button
                className="dashButton"
                aria-expanded={preview}
                onClick={() => show(!preview)}
              >
                Public profile
              </button>
            ) : artist && id ? (
              <Link className="dashButton" href={"/artists/" + id}>
                {sample ? "Sample profile" : "Public profile"} ↗
              </Link>
            ) : (
              <Link className="dashButton" href="/following">
                Following
              </Link>
            )}
          </div>
          {artist && (
            <Link className="analyticsEntry" href="/account/analytics">
              Artist analytics <span>↗</span>
            </Link>
          )}
          {artist && <VerificationLink profile={p} sample={sample} />}
          {sample && artist && preview && (
            <div className="previewCC">
              <small>PUBLIC PREVIEW</small>
              <Avatar p={p} />
              <h2>{p.name}</h2>
              <p>
                {p.privacy?.institution !== false && p.campus + " · "}
                {p.genre}
              </p>
              {p.privacy?.biography !== false && <p>{p.bio}</p>}
              <PublicReleases />
              {p.privacy?.medals !== false && (
                <Link href="/artists/sample-0/medals">Sample medals ↗</Link>
              )}
            </div>
          )}
          {sample && (
            <div className="lineCC">
              Preview as{" "}
              <div>
                {(["fan", "artist"] as const).map((role) => (
                  <button
                    className="dashButton"
                    aria-pressed={role === p.role}
                    key={role}
                    onClick={() => {
                      if (role !== p.role) switchRole();
                    }}
                  >
                    {role === "fan" ? "Fan" : "Artist"}
                  </button>
                ))}
              </div>
            </div>
          )}
          {!sample && <AdminDashboardLink />}
          <Link className="lineCC" href="/account/settings">
            Account settings ›
          </Link>
        </section>
        <section>
          {artist && <Music sample={sample} id={id} />}
          {(!artist || !sample) && <Library sample={sample} owner={p.name} />}
          {!sample && <PrivateRecords artistId={p.artistId} />}
          {children}
        </section>
      </div>
    </>
  );
}
