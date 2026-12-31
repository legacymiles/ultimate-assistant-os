"use client";

// ---------------------------------------------------------------------------
// The Styles popup — every style in Explore, one press from the artist's chat.
//
// Owner's pick of 31 Dec 2026, direction 2 "Polished"
// (docs/superpowers/specs/dtf-studio-create/design/styles-popup/): kinds down the
// side with Favourites, Last used and Mine on top, pictures in the middle, and a
// big look at the one you tapped before you use it. On a phone it is a sheet:
// kinds scroll across, and the look sits in a bar at the bottom.
//
// Drawn into the Studio's own root, because the dock clips what is inside it and
// <body> does not carry the Studio's fonts.
// ---------------------------------------------------------------------------

import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { categoriesWithStyles, exploreList, type ExploreQuery } from "@/lib/dtf/create/styles";
import type { ShirtStyle } from "@/lib/dtf/create/types";
import { StyleArt } from "./StyleArt";

type Kind = NonNullable<ExploreQuery["category"]>;

const EMPTY: Partial<Record<Kind, string>> = {
  Favourites: "No favourites yet. Tap a heart to keep a style here.",
  "Last used": "Nothing used yet. Styles you draw with show up here.",
  Mine: "No styles of your own yet. Save one from any design you like.",
};

export interface StylesPopupProps {
  styles: ShirtStyle[];
  loading: boolean;
  error: string | null;
  onRetry: () => void;
  value: string | undefined;
  /** What the button does right now: "Use this style", or "Redraw in this style". */
  useLabel: string;
  onUse: (s: ShirtStyle) => void;
  onClear: () => void;
  onFavourite: (s: ShirtStyle) => void;
  onClose: () => void;
}

export default function StylesPopup({ styles, loading, error, onRetry, value, useLabel, onUse, onClear, onFavourite, onClose }: StylesPopupProps) {
  const [kind, setKind] = useState<Kind>("All");
  const [q, setQ] = useState("");
  const [lookId, setLookId] = useState<string | undefined>(value);
  const box = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;

  // Kinds and counts do not follow the search, so the side list holds still while typing.
  const kinds = useMemo(() => (["All", "Favourites", "Last used", "Mine", ...categoriesWithStyles(styles)] as Kind[]).map((k) => ({ k, n: exploreList(styles, { category: k }).length })), [styles]);
  const list = useMemo(() => exploreList(styles, { q, category: kind }), [styles, q, kind]);
  const look = list.find((s) => s.id === lookId) ?? list[0] ?? null;

  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    box.current?.focus();
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        close.current();
      }
      if (e.key !== "Tab" || !box.current) return;
      const all = [...box.current.querySelectorAll<HTMLElement>("button:not(:disabled), input")].filter((x) => x.offsetParent);
      const [first, last] = [all[0], all[all.length - 1]];
      if (e.shiftKey && (document.activeElement === first || document.activeElement === box.current)) {
        e.preventDefault();
        last?.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first?.focus();
      }
    };
    window.addEventListener("keydown", key, true);
    return () => {
      window.removeEventListener("keydown", key, true);
      before?.focus?.();
    };
  }, []);

  return createPortal(
    <div className="dtfc dtfs" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={box} className="pop" role="dialog" aria-modal="true" aria-label="Styles" tabIndex={-1} data-standout="styles-popup">
        <header>
          <h2>Styles</h2>
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search styles" aria-label="Search styles" />
          {value && (
            <button type="button" className="cbtn xs" onClick={onClear}>
              No style
            </button>
          )}
          <button type="button" className="cbtn xs" onClick={onClose}>
            Close
          </button>
        </header>
        <div className="body">
          <div className="kinds" role="group" aria-label="Kinds of style">
            {kinds.map(({ k, n }) => (
              <button key={k} type="button" aria-pressed={k === kind} onClick={() => setKind(k)}>
                {k} <i>{n}</i>
              </button>
            ))}
          </div>
          <div className="grid" key={kind}>
            {list.map((s) => (
              <div key={s.id} className="card" data-on={s.id === look?.id || undefined}>
                <button type="button" className="pic" aria-pressed={s.id === look?.id} aria-label={`Look at ${s.name}`} onClick={() => setLookId(s.id)} onDoubleClick={() => onUse(s)}>
                  <StyleArt s={s} />
                </button>
                <button type="button" className="fav" aria-pressed={!!s.favorite} aria-label={s.favorite ? `Unfavourite ${s.name}` : `Favourite ${s.name}`} onClick={() => onFavourite(s)}>
                  <svg viewBox="0 0 24 24" aria-hidden>
                    <path d="M12 20.5S3.5 15.6 3.5 9.4A4.6 4.6 0 0 1 12 7a4.6 4.6 0 0 1 8.5 2.4c0 6.2-8.5 11.1-8.5 11.1Z" />
                  </svg>
                </button>
                <b>{s.name}</b>
                <small>{s.category}</small>
              </div>
            ))}
            {!list.length && (
              <div className="none" role="status">
                {error ? (
                  <>
                    <p>Your styles couldn&apos;t be loaded.</p>
                    <button type="button" className="cbtn sm" onClick={onRetry}>
                      Try again
                    </button>
                  </>
                ) : loading ? (
                  <p>Loading your styles…</p>
                ) : q ? (
                  <>
                    <p>No style matches “{q}”.</p>
                    <button type="button" className="cbtn sm" onClick={() => { setQ(""); setKind("All"); }}>
                      Show all styles
                    </button>
                  </>
                ) : (
                  <p>{EMPTY[kind] ?? "Nothing here yet."}</p>
                )}
              </div>
            )}
          </div>
          {look && (
            <aside className="look" aria-live="polite">
              <div className="pic">
                <StyleArt s={look} big />
              </div>
              <h3>{look.name}</h3>
              <p>{look.description}</p>
              <button type="button" className="cbtn go" onClick={() => onUse(look)}>
                {useLabel}
              </button>
            </aside>
          )}
        </div>
      </div>
    </div>,
    document.querySelector(".dtf-showroom") ?? document.body,
  );
}
