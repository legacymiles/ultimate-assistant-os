"use client";

// ---------------------------------------------------------------------------
// Editing what a channel is about.
//
// Shares are kept summing to 100 by normalizeShares on save — not by fighting
// the owner while they type. A slider that snaps every other slider as you drag
// is how an editor becomes unusable; here the numbers are theirs until Save,
// and the total is shown honestly as they go so nothing is a surprise.
//
// Starter pillars are offered, never imposed, and they are deliberately generic
// (Teach / Prove / Entertain / Invite). Naming pillars after a niche we only
// half know is how a studio starts telling its owner who they are.
// ---------------------------------------------------------------------------

import { useState } from "react";
import { normalizeShares, starterPillars } from "@/lib/social-personas/pillars";
import type { Cadence, Pillar, Series } from "@/lib/social-personas/types";

const CADENCES: Cadence[] = ["weekly", "twice-weekly", "monthly"];
const uid = (p: string) => `${p}${Math.random().toString(36).slice(2, 9)}`;

export function PillarsSheet({
  pillars,
  series,
  onClose,
  onSave,
}: {
  pillars: Pillar[];
  series: Series[];
  onClose: () => void;
  onSave: (next: { pillars: Pillar[]; series: Series[] }) => void;
}) {
  const [rows, setRows] = useState<Pillar[]>(pillars);
  const [shows, setShows] = useState<Series[]>(series);
  const [confirming, setConfirming] = useState<string | null>(null);

  const total = rows.reduce((n, p) => n + (Number.isFinite(p.share) ? Math.max(0, p.share) : 0), 0);
  const set = (id: string, patch: Partial<Pillar>) => setRows((list) => list.map((p) => (p.id === id ? { ...p, ...patch } : p)));

  const remove = (id: string) => {
    if (confirming !== id) {
      setConfirming(id);
      return;
    }
    setRows((list) => list.filter((p) => p.id !== id));
    // A series without its pillar is an orphan, so it goes with it — said in
    // the button's own label before the second press.
    setShows((list) => list.filter((s) => s.pillarId !== id));
    setConfirming(null);
  };

  return (
    <div className="ps-sheet fixed inset-0 z-[999] flex items-end justify-center bg-black/60 p-0 sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-label="Content pillars">
      <div className="flex max-h-[92dvh] w-full max-w-2xl flex-col overflow-hidden rounded-t-2xl border border-line bg-panel sm:rounded-2xl">
        <header className="flex items-center justify-between gap-2 border-b border-line px-4 py-3">
          <div>
            <h2 className="text-base font-semibold">Content pillars</h2>
            <p className="text-xs text-ink-muted">What this channel keeps coming back to, and how much of its posting each one holds.</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="rounded-lg border border-line px-2.5 py-1.5 text-xs">
            Close
          </button>
        </header>

        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-3">
          {rows.length === 0 && (
            <div className="rounded-xl border border-line-soft bg-black/20 p-3">
              <p className="text-sm">No pillars yet, so every post is one undifferentiated pile.</p>
              <p className="mt-1 text-xs text-ink-muted">
                Start from four that fit any channel and rename them to yours — they are a shape to edit, not a guess about your business.
              </p>
              <button
                type="button"
                onClick={() => setRows(starterPillars())}
                className="mt-2 rounded-lg border border-line bg-elevated px-3 py-1.5 text-xs font-medium"
              >
                Start with four
              </button>
            </div>
          )}

          {rows.map((p) => (
            <div key={p.id} className="space-y-2 rounded-xl border border-line-soft p-2.5">
              <div className="flex gap-2">
                <input
                  value={p.name}
                  onChange={(e) => set(p.id, { name: e.target.value })}
                  placeholder="Teach"
                  aria-label="Pillar name"
                  className="min-w-0 flex-1 rounded-lg border border-line bg-black/20 px-2.5 py-2 text-sm outline-none"
                />
                <label className="flex shrink-0 items-center gap-1.5 rounded-lg border border-line bg-black/20 px-2 text-sm">
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={p.share}
                    onChange={(e) => set(p.id, { share: Number(e.target.value) })}
                    aria-label={`${p.name || "Pillar"} share of posting, percent`}
                    className="w-14 bg-transparent py-2 text-right outline-none"
                  />
                  <span className="text-ink-muted">%</span>
                </label>
              </div>
              <input
                value={p.why}
                onChange={(e) => set(p.id, { why: e.target.value })}
                placeholder="Why this pillar exists for this channel"
                aria-label="Why this pillar exists"
                className="w-full rounded-lg border border-line bg-black/20 px-2.5 py-2 text-xs outline-none"
              />
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => remove(p.id)}
                  onBlur={() => setConfirming((c) => (c === p.id ? null : c))}
                  className={"rounded-lg border px-2.5 py-1 text-[11px] " + (confirming === p.id ? "border-amber-400/60 text-amber-300" : "border-line text-ink-muted")}
                >
                  {confirming === p.id
                    ? shows.some((s) => s.pillarId === p.id)
                      ? "Press again — this also removes its series"
                      : "Press again to remove"
                    : "Remove"}
                </button>
              </div>
            </div>
          ))}

          {rows.length > 0 && (
            <>
              <button
                type="button"
                onClick={() => setRows((list) => [...list, { id: uid("p_"), name: "", why: "", share: 0 }])}
                className="w-full rounded-lg border border-dashed border-line px-3 py-2 text-xs text-ink-muted hover:bg-elevated/50"
              >
                Add a pillar
              </button>

              <p className="text-xs text-ink-muted">
                These add up to {total}%.{" "}
                {total === 100 ? "Saved as they are." : "On save they are scaled to 100% in the same proportion."}
              </p>

              <section className="space-y-2 border-t border-line pt-3">
                <div>
                  <h3 className="text-sm font-semibold">Recurring series</h3>
                  <p className="text-xs text-ink-muted">A named slot inside a pillar — &ldquo;Friday fix-it&rdquo;. The planner keeps them coming round.</p>
                </div>
                {shows.map((s) => (
                  <div key={s.id} className="flex flex-wrap gap-2">
                    <input
                      value={s.name}
                      onChange={(e) => setShows((list) => list.map((x) => (x.id === s.id ? { ...x, name: e.target.value } : x)))}
                      placeholder="Friday fix-it"
                      aria-label="Series name"
                      className="min-w-0 flex-1 rounded-lg border border-line bg-black/20 px-2.5 py-2 text-sm outline-none"
                    />
                    <select
                      value={s.pillarId}
                      onChange={(e) => setShows((list) => list.map((x) => (x.id === s.id ? { ...x, pillarId: e.target.value } : x)))}
                      aria-label="Which pillar"
                      className="rounded-lg border border-line bg-black/20 px-2 py-2 text-xs"
                    >
                      {rows.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name || "Unnamed"}
                        </option>
                      ))}
                    </select>
                    <select
                      value={s.cadence}
                      onChange={(e) => setShows((list) => list.map((x) => (x.id === s.id ? { ...x, cadence: e.target.value as Cadence } : x)))}
                      aria-label="How often"
                      className="rounded-lg border border-line bg-black/20 px-2 py-2 text-xs"
                    >
                      {CADENCES.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => setShows((list) => list.filter((x) => x.id !== s.id))}
                      className="rounded-lg border border-line px-2.5 py-1 text-[11px] text-ink-muted"
                    >
                      Remove
                    </button>
                  </div>
                ))}
                <button
                  type="button"
                  onClick={() => setShows((list) => [...list, { id: uid("s_"), name: "", pillarId: rows[0].id, cadence: "weekly" }])}
                  className="w-full rounded-lg border border-dashed border-line px-3 py-2 text-xs text-ink-muted hover:bg-elevated/50"
                >
                  Add a series
                </button>
              </section>
            </>
          )}
        </div>

        <footer className="flex justify-end gap-2 border-t border-line px-4 py-3">
          <button type="button" onClick={onClose} className="rounded-lg border border-line px-3 py-2 text-xs">
            Cancel
          </button>
          <button
            type="button"
            onClick={() =>
              onSave({
                pillars: normalizeShares(rows.filter((p) => p.name.trim() !== "")),
                series: shows.filter((s) => s.name.trim() !== "" && rows.some((p) => p.id === s.pillarId)),
              })
            }
            className="rounded-lg border border-line bg-elevated px-3 py-2 text-xs font-medium"
          >
            Save pillars
          </button>
        </footer>
      </div>
    </div>
  );
}
