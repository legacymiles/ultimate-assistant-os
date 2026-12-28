"use client";

// Your Soundprints — a dense list, not a tile wall (owner's taste: database-style).
// Search, a genre filter and a sort; tick saved ones to combine; every row can be
// opened, sent to Create Music, renamed, duplicated or deleted (with a confirm).

import { useMemo, useState } from "react";
import { searchSummaries } from "@/lib/soundprint/spec";
import type { SoundprintSummary } from "@/lib/soundprint/types";

type Sort = "newest" | "name" | "tempo";

export function Library({
  items,
  state,
  error,
  onRetry,
  onOpen,
  onUse,
  onAction,
  onCombine,
  onNew,
  openId,
}: {
  items: SoundprintSummary[];
  state: "loading" | "ready" | "error";
  error: string;
  onRetry: () => void;
  onOpen: (id: string) => void;
  onUse: (s: SoundprintSummary) => void;
  onAction: (what: "duplicate" | "delete" | "rename", id: string, name?: string) => Promise<void>;
  onCombine: (ids: string[]) => void;
  onNew: () => void;
  openId?: string | null;
}) {
  const [q, setQ] = useState("");
  const [genre, setGenre] = useState("");
  const [sort, setSort] = useState<Sort>("newest");
  const [picked, setPicked] = useState<string[]>([]);
  const [menu, setMenu] = useState<string | null>(null);
  const [renaming, setRenaming] = useState<{ id: string; name: string } | null>(null);
  const [confirm, setConfirm] = useState<string | null>(null);

  const genres = useMemo(() => [...new Set(items.flatMap((i) => i.tags))].sort().slice(0, 40), [items]);
  const shown = useMemo(() => {
    let list = searchSummaries(items, q);
    if (genre) list = list.filter((i) => i.tags.includes(genre));
    const by: Record<Sort, (a: SoundprintSummary, b: SoundprintSummary) => number> = {
      newest: (a, b) => b.updatedAt.localeCompare(a.updatedAt),
      name: (a, b) => a.name.localeCompare(b.name),
      tempo: (a, b) => (a.bpm ?? 999) - (b.bpm ?? 999),
    };
    return [...list].sort(by[sort]);
  }, [items, q, genre, sort]);

  const toggle = (id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id].slice(-6)));

  return (
    <section className="spx-lib" aria-label="Your Soundprints">
      <div className="spx-bar">
        <h2 className="spx-h1">Your Soundprints</h2>
        <span className="spx-pill">{items.filter((i) => i.status === "saved").length} saved</span>
        <button type="button" className="spx-big spx-push" onClick={onNew}>
          + New from a song
        </button>
      </div>

      <div className="spx-bar spx-tools">
        <input className="spx-input" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search names, tags, sounds — “call-and-response”" aria-label="Search Soundprints" />
        <select className="spx-select" value={genre} onChange={(e) => setGenre(e.target.value)} aria-label="Filter by tag" data-component="select">
          <option value="">Every tag</option>
          {genres.map((g) => (
            <option key={g} value={g}>
              {g}
            </option>
          ))}
        </select>
        <select className="spx-select" value={sort} onChange={(e) => setSort(e.target.value as Sort)} aria-label="Sort">
          <option value="newest">Newest</option>
          <option value="name">Name A–Z</option>
          <option value="tempo">Tempo</option>
        </select>
      </div>

      <div className="spx-glass spx-rows">
        {state === "loading" && <p className="spx-empty">Loading your Soundprints…</p>}
        {state === "error" && (
          <div className="spx-note is-err">
            <p>
              <b>Couldn&apos;t load your library</b> · {error}
            </p>
            <button type="button" className="spx-big" onClick={onRetry}>
              Try again
            </button>
          </div>
        )}
        {state === "ready" && !items.length && <p className="spx-empty">Nothing saved yet — your first one appears here the moment you press Create Soundprint.</p>}
        {state === "ready" && items.length > 0 && !shown.length && <p className="spx-empty">Nothing matches. Clear the search or pick another tag.</p>}
        {shown.map((s) => (
          <div key={s.id} className={`spx-row ${openId === s.id ? "is-open" : ""}`}>
            <input
              type="checkbox"
              checked={picked.includes(s.id)}
              onChange={() => toggle(s.id)}
              disabled={s.status !== "saved"}
              aria-label={`Select ${s.name} to combine`}
              title={s.status === "saved" ? "Select to combine" : "Save it first to combine it"}
            />
            <span className="spx-cover" style={{ "--a": s.hues[0], "--b": s.hues[1] } as React.CSSProperties} aria-hidden />
            <div className="spx-nm">
              {renaming?.id === s.id ? (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (renaming.name.trim()) void onAction("rename", s.id, renaming.name.trim()).then(() => setRenaming(null));
                  }}
                  className="spx-bar"
                >
                  <input autoFocus className="spx-input" value={renaming.name} onChange={(e) => setRenaming({ id: s.id, name: e.target.value })} aria-label="New name" maxLength={60} />
                  <button className="spx-ghost" type="submit">
                    Rename
                  </button>
                  <button className="spx-ghost" type="button" onClick={() => setRenaming(null)}>
                    Cancel
                  </button>
                </form>
              ) : (
                <>
                  <b>{s.name}</b>
                  <span className="spx-dim">
                    {s.sources.length} song{s.sources.length === 1 ? "" : "s"} · {s.status === "saved" ? `v${s.version}` : "draft"}
                    {s.dirty ? " · unsaved edits" : ""} · {new Date(s.updatedAt).toLocaleDateString()}
                  </span>
                </>
              )}
            </div>
            <div className="spx-tg">
              {s.tags.slice(0, 3).map((t) => (
                <span key={t} className="spx-pill">
                  {t}
                </span>
              ))}
            </div>
            <span className="spx-dim spx-hide">{s.bpm ? `${s.bpm} BPM` : ""}</span>
            <div className="spx-act">
              <button type="button" className="spx-ghost" onClick={() => onOpen(s.id)}>
                Open
              </button>
              <button
                type="button"
                className="spx-ghost"
                onClick={() => onUse(s)}
                disabled={s.status !== "saved"}
                title={s.status === "saved" ? `Use version ${s.version} in Create Music` : "Create the Soundprint first"}
              >
                Use in Create Music
              </button>
              <div className="spx-menuwrap">
                <button type="button" className="spx-ghost" aria-haspopup="menu" aria-expanded={menu === s.id} onClick={() => setMenu(menu === s.id ? null : s.id)} data-component="dropdown-menu">
                  More ▾
                </button>
                {menu === s.id && (
                  <>
                    <button type="button" className="spx-scrim" aria-hidden tabIndex={-1} onClick={() => setMenu(null)} />
                    <div className="spx-menu" role="menu">
                      <button role="menuitem" type="button" onClick={() => (setMenu(null), setRenaming({ id: s.id, name: s.name }))}>
                        Rename
                      </button>
                      <button role="menuitem" type="button" onClick={() => (setMenu(null), void onAction("duplicate", s.id))}>
                        Duplicate
                      </button>
                      <button role="menuitem" type="button" className="is-bad" onClick={() => (setMenu(null), setConfirm(s.id))}>
                        Delete…
                      </button>
                    </div>
                  </>
                )}
              </div>
            </div>
            {confirm === s.id && (
              <div className="spx-note is-ok spx-full">
                <p>
                  <b>Delete “{s.name}”?</b> · all its versions go too. Other Soundprints that share its songs keep the audio.
                </p>
                <button type="button" className="spx-ghost" onClick={() => setConfirm(null)}>
                  Keep it
                </button>
                <button type="button" className="spx-big is-danger" onClick={() => (setConfirm(null), void onAction("delete", s.id))}>
                  Delete
                </button>
              </div>
            )}
          </div>
        ))}
      </div>

      {picked.length > 0 && (
        <div className="spx-glass spx-sel">
          <b>{picked.length} selected</b>
          <span className="spx-dim">
            {picked.length < 2 ? "Pick one more to combine." : "Combine keeps each one's ingredients separate — you choose what to take from each."}
          </span>
          <button type="button" className="spx-ghost" onClick={() => setPicked([])}>
            Clear
          </button>
          <button type="button" className="spx-big spx-push" disabled={picked.length < 2} onClick={() => (onCombine(picked), setPicked([]))}>
            Combine into a new Soundprint
          </button>
        </div>
      )}
    </section>
  );
}
