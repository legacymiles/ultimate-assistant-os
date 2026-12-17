"use client";

// ---------------------------------------------------------------------------
// Pick a style — the popup, with every style in it, as pictures.
//
// The owner, 16 Dec 2026: "on the style mixer users should be able to select
// either one and a pop up window will show all styleprints, users can select
// any. for either one of the mixes."
//
// What was there instead: a text field and twelve name-only pills, capped, in
// the corner of a panel. That is the Obvious Features Law failing twice over —
// the thing is small, and it shows you words when the whole app is about how
// something LOOKS. You cannot choose a look from a list of names.
//
// So: a real dialog, every style in it, each as its own picture, searchable
// and filterable by category, with the one you are replacing named in the
// title. Esc closes it, the backdrop closes it, focus starts in the search
// box, and the grid is the same StyleCard the wall uses so a style looks the
// same wherever you meet it.
// ---------------------------------------------------------------------------

import { useEffect, useMemo, useRef, useState } from "react";
import type { Category, Styleprint } from "@/lib/image-studio/styleprint/types";
import { CATEGORIES } from "@/lib/image-studio/styleprint/types";
import { Icon } from "./icons";
import { StyleCard } from "./parts";

export function StylePicker({
  pool,
  title,
  note,
  taken = [],
  onPick,
  onClose,
}: {
  /** Every style that may be chosen. */
  pool: Styleprint[];
  /** What this picker is FOR, said in the heading. */
  title: string;
  /** One line under it. */
  note: string;
  /** Ids already on the bench: shown, marked, and not pickable twice. */
  taken?: string[];
  onPick: (id: string) => void;
  onClose: () => void;
}) {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<Category | "">("");
  const search = useRef<HTMLInputElement>(null);

  useEffect(() => {
    search.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const counts = useMemo(() => {
    const out = new Map<string, number>();
    for (const s of pool) out.set(s.category, (out.get(s.category) ?? 0) + 1);
    return out;
  }, [pool]);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return pool.filter((s) => {
      if (category && s.category !== category) return false;
      if (!q) return true;
      return `${s.name} ${s.description} ${s.category} ${s.creator}`.toLowerCase().includes(q);
    });
  }, [pool, query, category]);

  return (
    <div className="sheet-back" role="presentation" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label={title}>
        <header className="sheet-head">
          <div>
            <p className="kicker">Pick a style</p>
            <h2 className="h3">{title}</h2>
            <p className="muted">{note}</p>
          </div>
          <button className="btn btn-sm" type="button" onClick={onClose}>
            <Icon name="close" size={18} />
            <span>Close</span>
          </button>
        </header>

        <div className="sheet-filters">
          <input
            ref={search}
            className="input"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search by name, what it does, or who made it"
            aria-label="Search styles"
          />
          <div className="pills" role="group" aria-label="Filter by category">
            <button type="button" className="pill" aria-pressed={category === ""} onClick={() => setCategory("")}>
              Everything {pool.length}
            </button>
            {CATEGORIES.filter((c) => counts.get(c)).map((c) => (
              <button key={c} type="button" className="pill" aria-pressed={category === c} onClick={() => setCategory(c)}>
                {c} {counts.get(c)}
              </button>
            ))}
          </div>
        </div>

        <div className="sheet-body">
          {shown.length ? (
            <div className="grid grid-pick">
              {shown.map((s) => {
                const on = taken.includes(s.id);
                return (
                  <div className={`pick-slot${on ? " is-taken" : ""}`} key={s.id}>
                    <StyleCard style={s} onOpen={() => !on && onPick(s.id)} />
                    <button className="btn" type="button" data-primary={on ? undefined : ""} disabled={on} onClick={() => onPick(s.id)}>
                      <Icon name={on ? "check" : "mixer"} size={18} />
                      <span>{on ? "Already on the bench" : `Use ${s.name}`}</span>
                    </button>
                  </div>
                );
              })}
            </div>
          ) : (
            <p className="muted">
              Nothing matches &ldquo;{query}&rdquo;{category ? ` in ${category}` : ""}. Clear the search, or try another category — there are {pool.length} styles here in all.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
