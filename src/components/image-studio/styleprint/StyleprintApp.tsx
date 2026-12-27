"use client";

// ---------------------------------------------------------------------------
// Styleprint — the shell.
//
// A separate application inside Image Studio: its own navigation, its own
// workspace, its own data, its own routes. It mounts nothing from Inspire and
// changes nothing of Inspire's; the two share accounts and the hub's AI
// provider, and that is all.
//
// Navigation is a labelled rail on a laptop and a tab bar on a phone, and the
// current screen is always one tap from any other — nothing in this app is more
// than two clicks from where you land.
// ---------------------------------------------------------------------------

import { useCallback, useEffect, useMemo, useState, type CSSProperties } from "react";
import dynamic from "next/dynamic";
import { useStyleprint } from "@/lib/image-studio/styleprint/useStyleprint";
import { HOUSE_HUE, roomHue } from "@/lib/image-studio/styleprint/room";
import { Icon, Mark, type IconName } from "./icons";
import { ExploreView } from "./ExploreView";
import { Aurora } from "./Aurora";
import "./styleprint.css";

// Explore is what you land on, so it ships with the shell. The other eight
// screens are a tap away and arrive then — the whole app in one bundle was
// 399 KB of JavaScript before a single style had been looked at.
const loading = () => <div className="panel shimmer" style={{ minHeight: 420 }} aria-busy="true" />;
const CreateView = dynamic(() => import("./CreateView").then((m) => m.CreateView), { loading });
const MixerView = dynamic(() => import("./MixerView").then((m) => m.MixerView), { loading });
const LibraryView = dynamic(() => import("./LibraryView").then((m) => m.LibraryView), { loading });
const HistoryView = dynamic(() => import("./HistoryView").then((m) => m.HistoryView), { loading });
const DetailView = dynamic(() => import("./DetailView").then((m) => m.DetailView), { loading });
const GenerateView = dynamic(() => import("./GenerateView").then((m) => m.GenerateView), { loading });
const CreatorView = dynamic(() => import("./CreatorView").then((m) => m.CreatorView), { loading });
const ModerationView = dynamic(() => import("./ModerationView").then((m) => m.ModerationView), { loading });

export type Screen =
  | { at: "explore"; published?: string }
  | { at: "create"; draftId?: string }
  | { at: "mixer"; seed?: string }
  | { at: "mine"; shelf?: string }
  | { at: "history" }
  | { at: "style"; id: string }
  | { at: "generate"; id: string; prompt?: string; draft?: boolean }
  | { at: "creator"; id: string }
  | { at: "moderation" };

const NAV: { at: Screen["at"]; icon: IconName; label: string; shelf?: string }[] = [
  { at: "explore", icon: "explore", label: "Explore" },
  { at: "create", icon: "create", label: "Create" },
  { at: "mixer", icon: "mixer", label: "Mixer" },
  { at: "mine", icon: "mine", label: "Mine" },
  { at: "mine", icon: "fav", label: "Favorites", shelf: "favorites" },
  { at: "history", icon: "history", label: "History" },
];

/** The screen in the address bar, so a style can be linked to and shared. */
function readHash(): Screen {
  if (typeof window === "undefined") return { at: "explore" };
  const raw = window.location.hash.replace(/^#/, "");
  const [at, value] = raw.split("/");
  switch (at) {
    case "create":
      return { at: "create", draftId: value || undefined };
    case "mixer":
      return { at: "mixer", seed: value || undefined };
    case "mine":
      return { at: "mine", shelf: value || undefined };
    case "history":
      return { at: "history" };
    case "style":
      return value ? { at: "style", id: value } : { at: "explore" };
    case "generate":
      // "draft:<id>" is a Mixer draft on its way to the one chat bar; a bare
      // id is a saved style. The Mixer used to carry its own subject box and
      // Draw button, which made a second place to type a prompt.
      if (!value) return { at: "explore" };
      return value.startsWith("draft:") ? { at: "generate", id: value.slice(6), draft: true } : { at: "generate", id: value };
    case "creator":
      return value ? { at: "creator", id: value } : { at: "explore" };
    case "moderation":
      return { at: "moderation" };
    default:
      return { at: "explore" };
  }
}

function toHash(s: Screen): string {
  switch (s.at) {
    case "create":
      return s.draftId ? `#create/${s.draftId}` : "#create";
    case "mixer":
      return s.seed ? `#mixer/${s.seed}` : "#mixer";
    case "mine":
      return s.shelf ? `#mine/${s.shelf}` : "#mine";
    case "style":
      return `#style/${s.id}`;
    case "generate":
      return s.draft ? `#generate/draft:${s.id}` : `#generate/${s.id}`;
    case "creator":
      return `#creator/${s.id}`;
    case "moderation":
      return "#moderation";
    case "history":
      return "#history";
    default:
      return "#explore";
  }
}

export default function StyleprintApp() {
  const api = useStyleprint();
  const [screen, setScreen] = useState<Screen>({ at: "explore" });
  const [query, setQuery] = useState("");

  useEffect(() => {
    setScreen(readHash());
    const onHash = () => setScreen(readHash());
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  const go = useCallback((next: Screen) => {
    setScreen(next);
    if (typeof window !== "undefined") window.history.pushState(null, "", toHash(next));
    window.scrollTo({ top: 0 });
  }, []);

  const { loadLibrary, loadHistory } = api;
  useEffect(() => {
    if (screen.at === "mine") void loadLibrary();
    if (screen.at === "history") void loadHistory();
  }, [screen.at, loadLibrary, loadHistory]);

  const nav = useMemo(
    () =>
      NAV.map((n) => {
        const current = n.at === screen.at && (n.shelf ?? "") === (screen.at === "mine" ? (screen.shelf ?? "") : "");
        return (
          <button
            key={n.label}
            type="button"
            className="rail-item"
            aria-current={current ? "page" : undefined}
            onClick={() => go(n.at === "mine" ? { at: "mine", shelf: n.shelf } : ({ at: n.at } as Screen))}
          >
            <Icon name={n.icon} />
            <span>{n.label}</span>
          </button>
        );
      }),
    [screen, go],
  );

  const onSearch = (value: string) => {
    setQuery(value);
    if (value && screen.at !== "explore") go({ at: "explore" });
  };

  // The whole room takes the colour of whatever style is open — measured off
  // that style's own picture, not picked. Back on Explore it returns to the
  // house hue.
  const room = useMemo(() => {
    const id = "id" in screen ? screen.id : null;
    const open = id ? api.explore?.styles.find((s) => s.id === id) : null;
    return open ? roomHue(open) : HOUSE_HUE;
  }, [screen, api.explore]);

  return (
    <div className="sp-root" style={{ ["--room"]: room } as CSSProperties}>
      {/* The first thing a keyboard reaches, so the rail's eleven stops are
          skippable rather than compulsory. */}
      <a className="skip-link" href="#sp-main">
        Skip to the page
      </a>
      {/* Mounted here, once, rather than per view: it sits behind every screen
          and costs one composited layer instead of eleven. */}
      <Aurora />
      <div className="shell">
        <nav className="rail" aria-label="Styleprint">
          {/* The mark is a mark, not a control: an icon-only button is a
              feature nobody finds, and the word "Styleprint" in the top bar
              already goes home. */}
          <div className="rail-mark" aria-hidden>
            <Mark />
          </div>
          {nav}
          <div className="rail-spacer" />
          {api.me?.owner ? (
            <button type="button" className="rail-item" aria-current={screen.at === "moderation" ? "page" : undefined} onClick={() => go({ at: "moderation" })}>
              <Icon name="flag" />
              <span>Reports</span>
            </button>
          ) : null}
          <a className="rail-item" href="/apps/image-studio/inspire">
            <Icon name="spark" />
            <span>Inspire</span>
          </a>
        </nav>

        <main className="main" id="sp-main">
          <header className="topbar">
            <button type="button" className="serif brand" onClick={() => go({ at: "explore" })}>
              Styleprint
            </button>
            <span className="tag">Image&nbsp;Studio</span>
            <label className="search">
              <Icon name="search" size={20} />
              <input
                type="search"
                value={query}
                onChange={(e) => onSearch(e.target.value)}
                placeholder="Search styles, creators, looks…"
                aria-label="Search Styleprint"
              />
            </label>
            <span style={{ flex: 1 }} />
            <button type="button" className="btn btn-sm" onClick={() => go({ at: "mine", shelf: "private" })}>
              <Icon name="mine" size={18} />
              <span>{api.library ? `${api.library.owned.length} of mine` : "My styles"}</span>
            </button>
            <div className="avatar" title={api.me?.signedIn ? `${api.me.handle} — signed in` : "Not signed in"}>
              {(api.me?.handle ?? "?").slice(0, 1).toUpperCase()}
            </div>
          </header>

          {screen.at === "explore" ? <ExploreView api={api} query={query} go={go} published={screen.published} /> : null}
          {screen.at === "create" ? <CreateView api={api} go={go} draftId={screen.draftId} /> : null}
          {screen.at === "mixer" ? <MixerView api={api} go={go} seed={screen.seed} /> : null}
          {screen.at === "mine" ? <LibraryView api={api} go={go} shelf={screen.shelf} /> : null}
          {screen.at === "history" ? <HistoryView api={api} go={go} /> : null}
          {screen.at === "style" ? <DetailView api={api} go={go} id={screen.id} /> : null}
          {screen.at === "generate" ? <GenerateView api={api} go={go} id={screen.id} draft={screen.draft} /> : null}
          {screen.at === "creator" ? <CreatorView api={api} go={go} id={screen.id} /> : null}
          {screen.at === "moderation" ? <ModerationView api={api} go={go} /> : null}

          {/* The page ends somewhere. Without this it stopped on whatever card
              the grid happened to finish with. */}
          <footer className="sp-foot">
            <div>
              <b className="serif">Styleprint</b>
              <p>
                A picture becomes a style you can use on anything: fourteen characteristics read out of a reference,
                written down, and sent with your prompt. Free to use.
              </p>
            </div>
            <nav aria-label="Styleprint footer">
              <button type="button" onClick={() => go({ at: "explore" })}>
                Explore styles
              </button>
              <button type="button" onClick={() => go({ at: "create" })}>
                Create a Styleprint
              </button>
              <button type="button" onClick={() => go({ at: "mixer" })}>
                Style Mixer
              </button>
              <a href="/apps/image-studio/inspire">Inspire</a>
            </nav>
          </footer>

          {/* Out of the flow on purpose. These used to sit above the headline:
              they pushed the whole page down the moment a fetch answered
              (0.225 of layout shift on a phone), and they made "Invalid API
              key" the first line a visitor read. A fixed stack shifts nothing
              and still cannot be missed. */}
          <div className="toasts">
            {api.explore?.notice || api.library?.notice ? (
              <div className="notice" data-tone="warn">
                <Icon name="warn" />
                <p>{api.explore?.notice || api.library?.notice}</p>
              </div>
            ) : null}
            {api.error ? (
              <div className="notice" data-tone="warn" role="alert">
                <Icon name="warn" />
                <p>{api.error}</p>
                <button type="button" className="btn btn-sm" onClick={() => api.setError("")}>
                  <Icon name="close" size={16} />
                  <span>Dismiss</span>
                </button>
              </div>
            ) : null}
          </div>
        </main>
      </div>

      <nav className="tabbar" aria-label="Styleprint">
        {nav}
      </nav>
    </div>
  );
}
