"use client";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { Search, TrendingUp } from "lucide-react";
import {
  campusPicks,
  type Item,
  sampleResults,
  types,
  campuses,
  genres,
  fold,
  type Sections,
} from "./catalogue";
import { Row } from "./row";
import { getDemo } from "../account/demo";
import { request } from "../../services/account";
import {
  followedReleases,
  preferencesForAccount,
  recentSearches,
  recommendations,
  suggestions,
} from "./private";
import type { Catalogue } from "../../services/discovery";

function title(key: string) {
  const value =
    (
      {
        rising: "Rising artists",
        directory: "Artists",
        institutions: "Explore campuses",
        editors_picks: "Editors’ picks",
      } as Record<string, string>
    )[key] ?? key.replaceAll("_", " ");
  return value.charAt(0).toUpperCase() + value.slice(1);
}
export function Explore({
  data,
  options,
  signedIn = false,
  features,
}: {
  signedIn?: boolean;
  features?: string[];
  data?: Catalogue;
  options?: Sections;
}) {
  const params = useSearchParams();
  const router = useRouter();
  const q = params.get("q") ?? "",
    style = params.get("genre") ?? "",
    school = params.get("institution") ?? "",
    type = params.get("type") || "all";
  const clean = params.get("clean") === "true";
  const filtered = !!(
    clean ||
    q.trim() ||
    style ||
    school ||
    type !== "all" ||
    params.get("cursor")
  );
  const [text, setText] = useState(q);
  const [recent, setRecent] = useState<{ target: string; id?: string }[]>([]);
  const [releases, setReleases] = useState<Item[]>([]);
  const [picks, setPicks] = useState<Item[]>();
  const [record, allow] = useState(false);
  const [error, warn] = useState("");
  const [matches, setMatches] = useState<Item[]>([]);
  const [dismissed, setDismissed] = useState<Item>();
  const [busy, setBusy] = useState(false);
  const suggest = features?.includes("discovery.suggestions");
  useEffect(() => {
    setMatches([]);
    if (!suggest || text.trim() === q || Array.from(text.trim()).length < 2)
      return;
    const controller = new AbortController();
    const query = new URLSearchParams(params);
    query.set("q", text.trim());
    query.delete("cursor");
    const timer = setTimeout(() => {
      suggestions(query, controller.signal)
        .then((items) => {
          if (!controller.signal.aborted) setMatches(items);
        })
        .catch(() => {});
    }, 250);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [text, q, params, suggest]);
  function select(item: Item, term: string) {
    if (!term.trim()) return;
    if (term !== q) remember(term);
    if (record && features?.includes("discovery.trends"))
      void request("me/search-selections", "POST", {
        kind: item.kind,
        id: item.id,
      }).catch(() => {});
  }
  async function forget(id: string) {
    setBusy(true);
    warn("");
    try {
      await request("me/searches/" + id, "DELETE");
      setRecent((list) => list.filter((row) => row.id !== id));
    } catch {
      warn("Could not remove this search. Try again.");
    } finally {
      setBusy(false);
    }
  }
  async function dismiss(item?: Item, undo = false) {
    if (
      !item &&
      !confirm(
        "Restore all hidden suggestions? Your follows and history will stay unchanged.",
      )
    )
      return;
    setBusy(true);
    warn("");
    try {
      if (!item) await request("me/dismissals", "DELETE");
      else if (undo) await request("me/dismissals/" + item.id, "DELETE");
      else await request("me/dismissals", "POST", { id: item.id });
      setDismissed(undo ? undefined : item);
      setPicks(await recommendations());
    } catch {
      warn("Could not refresh suggestions. Reload Explore to try again.");
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => setText(q), [q]);
  useEffect(() => {
    if (data) {
      let active = true;
      const controller = new AbortController();
      setReleases([]);
      allow(false);
      setRecent([]);
      setPicks(undefined);
      if (
        !signedIn ||
        !features?.some((flag) =>
          [
            "engagement.recommendations",
            "discovery.recommendations",
            "discovery.history",
            "discovery.trends",
          ].includes(flag),
        )
      )
        return;
      preferencesForAccount()
        .then((p) => {
          if (!active) return;
          if (
            p.recommendations &&
            !filtered &&
            features?.includes("engagement.recommendations") &&
            features.includes("music.public")
          )
            followedReleases(controller.signal)
              .then((items) => {
                if (active) setReleases(items);
              })
              .catch(() => {});
          allow(p.search_history);
          if (p.search_history && features?.includes("discovery.history"))
            recentSearches()
              .then((items) => {
                if (active) {
                  setRecent(items);
                }
              })
              .catch(() => {});
          if (
            p.recommendations &&
            features?.includes("discovery.recommendations")
          )
            recommendations()
              .then((items) => {
                if (active) setPicks(items);
              })
              .catch(() => {});
        })
        .catch(() => {});
      return () => {
        active = false;
        controller.abort();
      };
    }
    try {
      const demo = getDemo();
      if (demo?.active && localStorage.getItem("cc.picks") !== "off")
        setPicks(campusPicks(demo.campus));
      if (localStorage.getItem("cc.pause") === "yes") return;
      const list = JSON.parse(
        sessionStorage.getItem("cc.preview.recent") ?? "[]",
      );
      if (Array.isArray(list))
        setRecent(
          list
            .filter((x) => typeof x === "string")
            .slice(0, 5)
            .map((target: string) => ({ target })),
        );
    } catch {}
  }, [data, signedIn, features, filtered]);
  function remember(value: string) {
    if (data) {
      if (record && features?.includes("discovery.history")) {
        warn("");
        request(
          "me/searches",
          value ? "POST" : "DELETE",
          value ? { query: value.trim() } : undefined,
        )
          .then(() => {
            if (!value) setRecent([]);
          })
          .catch(() => warn("Could not update recent searches."));
      }
      return;
    }
    try {
      if (localStorage.getItem("cc.pause") === "yes") return;
    } catch {}
    const list = value.trim()
      ? [
          value.trim(),
          ...recent.map((r) => r.target).filter((r) => fold(r) !== fold(value)),
        ].slice(0, 5)
      : [];
    setRecent(list.map((target) => ({ target })));
    try {
      sessionStorage.setItem("cc.preview.recent", JSON.stringify(list));
    } catch {}
  }
  function change(patch: Record<string, string>, reset = false) {
    const next = reset ? new URLSearchParams() : new URLSearchParams(params);
    next.delete("cursor");
    if (data && !reset && text !== q && !("cursor" in patch))
      patch = { q: text.trim(), ...patch };
    for (const [key, value] of Object.entries(patch))
      if (value) next.set(key, value);
      else next.delete(key);
    const url = "/explore" + (next.size ? "?" + next : "");
    if (reset) setText("");
    if (data && patch.cursor) router.push(url);
    else if (data) router.replace(url, { scroll: false });
    else window.history.replaceState(null, "", url);
  }
  const sections = data?.sections ?? sampleResults(q, style, school, type);
  const groups = Object.entries(sections).filter(
    ([key, items]) => key !== "genres" && items.length,
  );
  const styles = options ? (options.genres ?? []) : genres;
  const schools = options ? (options.institutions ?? []) : campuses;
  const from = "/explore" + (params.size ? "?" + params : "");
  function chips(label: string, values: string[] | typeof recent) {
    const rows = values.map((v): { target: string; id?: string } =>
      typeof v === "string" ? { target: v } : v,
    );
    return (
      <div className="chips">
        <strong>{label}</strong>
        {rows.map(({ target: value, id }) => (
          <span key={id ?? value}>
            <button
              onClick={() => {
                remember(value);
                change({ q: value });
              }}
            >
              {value}
            </button>
            {label === "Recent" && data && id && (
              <button
                disabled={busy}
                aria-label={"Remove search " + value}
                onClick={() => forget(id)}
              >
                ×
              </button>
            )}
          </span>
        ))}
        {label === "Recent" && (
          <button disabled={busy} onClick={() => remember("")}>
            Clear recent
          </button>
        )}
      </div>
    );
  }
  return (
    <div className="discover">
      <div className="discoverHead">
        <h1>Explore</h1>
        <form
          role="search"
          onSubmit={(event) => {
            event.preventDefault();
            if (text.trim()) remember(text);
            change({ q: text.trim() });
          }}
        >
          <Search size={20} aria-hidden />
          <input
            type="search"
            aria-label="Search artists, songs and campuses"
            placeholder="Artists, songs or campuses"
            maxLength={100}
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              if (!data) change({ q: e.target.value });
            }}
          />
          <button>Search</button>
        </form>
        {matches.length > 0 && (
          <section aria-label="Search suggestions">
            {matches.map((item) => (
              <Row
                key={item.kind + item.id}
                item={item}
                from={from}
                onSelect={() => select(item, text)}
              />
            ))}
          </section>
        )}
      </div>
      <div className="filters">
        <div className="chips">
          {data && (
            <button
              aria-pressed={clean}
              onClick={() => change({ clean: clean ? "" : "true" })}
            >
              Clean only
            </button>
          )}
          {styles.map((s) => (
            <button
              key={s.id}
              aria-pressed={style === s.id}
              onClick={() => change({ genre: style === s.id ? "" : s.id })}
            >
              {s.name}
            </button>
          ))}
        </div>
        {!!schools.length && (
          <select
            aria-label="Filter by campus"
            value={school}
            onChange={(e) => change({ institution: e.target.value })}
          >
            <option value="">All campuses</option>
            {schools.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        )}
      </div>
      {filtered ? (
        <div className="chips resultNav">
          {Object.entries(types).map(([k, label]) => (
            <button
              key={k}
              aria-pressed={type === k}
              onClick={() => change({ type: k === "all" ? "" : k })}
            >
              {label}
            </button>
          ))}
          <button onClick={() => change({}, true)}>Clear filters</button>
        </div>
      ) : (
        <>
          {!!recent.length && chips("Recent", recent)}
          {!data && (
            <>
              <div className="trend">
                <TrendingUp aria-hidden />
                {chips("Trending searches", [
                  "Soft Life",
                  "Alté",
                  "After Hours",
                  "UNILAG",
                ])}
              </div>
            </>
          )}
        </>
      )}
      {error && <p role="alert">{error}</p>}
      {!filtered && releases.length > 0 && (
        <section>
          <h2>Releases from your follows</h2>
          {releases.map((item) => (
            <Row key={item.id} item={item} from={from} />
          ))}
        </section>
      )}
      {!filtered && picks && (
        <section>
          <h2>For you</h2>
          {data && (
            <button
              className="textButton"
              disabled={busy}
              onClick={() => dismiss()}
            >
              Restore hidden suggestions
            </button>
          )}
          {dismissed && (
            <button
              className="dashButton"
              disabled={busy}
              onClick={() => dismiss(dismissed, true)}
            >
              Undo hiding {dismissed.name}
            </button>
          )}
          {!picks.length && <p>No suggestions yet.</p>}
          {picks.map((item) =>
            data ? (
              <div key={item.id}>
                <Row item={item} from={from} />
                <button
                  className="dashButton"
                  disabled={busy}
                  onClick={() => dismiss(item)}
                >
                  Hide suggestion for {item.name}
                </button>
              </div>
            ) : (
              <Row key={item.id} item={item} from={from} />
            ),
          )}
        </section>
      )}
      {!groups.length ? (
        <section role="status" className="quiet">
          <h2>
            {data?.message ?? (filtered ? "No matches" : "No highlights yet")}
          </h2>
          {filtered && (
            <button onClick={() => change({}, true)}>Back to Explore</button>
          )}
        </section>
      ) : (
        <div className="discoverGrid">
          {groups.map(([key, items]) => (
            <section key={key}>
              <h2>
                {title(key)} {filtered && <small>{items.length}</small>}
              </h2>
              {title(key) === "Rising artists" && (
                <p>Biggest gains nationwide this week</p>
              )}
              {title(key) === "New releases" && <p>Latest from all campuses</p>}
              {items.map((item) => (
                <Row
                  key={item.kind + item.id}
                  item={item}
                  from={from}
                  onSelect={() =>
                    data ? select(item, q) : q.trim() && remember(q)
                  }
                />
              ))}
            </section>
          ))}
        </div>
      )}
      {data?.next && (
        <button onClick={() => change({ cursor: data.next! })}>
          Next results →
        </button>
      )}
    </div>
  );
}
