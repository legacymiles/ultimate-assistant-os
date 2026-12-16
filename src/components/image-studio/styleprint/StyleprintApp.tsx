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

import { useCallback, useEffect, useMemo, useState } from "react";
import { useStyleprint } from "@/lib/image-studio/styleprint/useStyleprint";
import { Icon, Mark, type IconName } from "./icons";
import { ExploreView } from "./ExploreView";
import { CreateView } from "./CreateView";
import { MixerView } from "./MixerView";
import { LibraryView } from "./LibraryView";
import { HistoryView } from "./HistoryView";
import { DetailView } from "./DetailView";
import { GenerateView } from "./GenerateView";
import { CreatorView } from "./CreatorView";
import { ModerationView } from "./ModerationView";
import "./styleprint.css";

export type Screen =
  | { at: "explore" }
  | { at: "create"; draftId?: string }
  | { at: "mixer"; seed?: string }
  | { at: "mine"; shelf?: string }
  | { at: "history" }
  | { at: "style"; id: string }
  | { at: "generate"; id: string; prompt?: string }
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
      return value ? { at: "generate", id: value } : { at: "explore" };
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
      return `#generate/${s.id}`;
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

  return (
    <div className="sp-root">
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

          {screen.at === "explore" ? <ExploreView api={api} query={query} go={go} /> : null}
          {screen.at === "create" ? <CreateView api={api} go={go} draftId={screen.draftId} /> : null}
          {screen.at === "mixer" ? <MixerView api={api} go={go} seed={screen.seed} /> : null}
          {screen.at === "mine" ? <LibraryView api={api} go={go} shelf={screen.shelf} /> : null}
          {screen.at === "history" ? <HistoryView api={api} go={go} /> : null}
          {screen.at === "style" ? <DetailView api={api} go={go} id={screen.id} /> : null}
          {screen.at === "generate" ? <GenerateView api={api} go={go} id={screen.id} /> : null}
          {screen.at === "creator" ? <CreatorView api={api} go={go} id={screen.id} /> : null}
          {screen.at === "moderation" ? <ModerationView api={api} go={go} /> : null}
        </main>
      </div>

      <nav className="tabbar" aria-label="Styleprint">
        {nav}
      </nav>
    </div>
  );
}
