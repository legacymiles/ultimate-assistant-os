"use client";

// ---------------------------------------------------------------------------
// What this channel keeps coming back to, and what it is neglecting.
//
// The read-out is the point. A list of drafts cannot tell anyone that they have
// written nine jokes and no proof; a share against a target can, in one line,
// above the calendar it is measured on.
//
// Every number comes from src/lib/social-personas/pillars.ts (tested there).
// Nothing here is hidden behind a hover or an icon: the starved pillar is named
// in words, and the two things to do about it — edit the pillars, plan the next
// stretch — are full labelled buttons (the Obvious Features Law).
// ---------------------------------------------------------------------------

import { pillarBalance } from "@/lib/social-personas/pillars";
import type { Draft, Persona } from "@/lib/social-personas/types";

export function PillarBar({
  persona,
  from,
  days,
  busy,
  onEdit,
  onPlan,
  onFocus,
  focused,
}: {
  persona: Persona;
  /** First day of the window being looked at, YYYY-MM-DD. */
  from: string;
  days: number;
  busy?: boolean;
  onEdit: () => void;
  onPlan: () => void;
  /** Click a pillar to highlight its posts on the calendar. */
  onFocus?: (pillarId: string | null) => void;
  focused?: string | null;
}) {
  const pillars = persona.pillars ?? [];
  const drafts: Draft[] = persona.drafts;
  const balance = pillarBalance(pillars, drafts, { from, days });

  return (
    <section className="rounded-xl border border-line bg-panel/60 p-3" aria-label="Content pillars">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="text-sm font-semibold">Pillars</h3>
          <p className="mt-0.5 text-xs leading-snug text-ink-muted">{balance.reading}</p>
        </div>
        <div className="flex shrink-0 flex-wrap gap-1.5">
          <button
            type="button"
            onClick={onEdit}
            className="rounded-lg border border-line px-3 py-1.5 text-xs font-medium hover:bg-elevated"
          >
            {pillars.length ? "Edit pillars" : "Set up pillars"}
          </button>
          <button
            type="button"
            onClick={onPlan}
            disabled={busy}
            className="rounded-lg border border-line bg-elevated px-3 py-1.5 text-xs font-medium hover:bg-elevated/80 disabled:opacity-50"
          >
            {busy ? "Planning…" : `Plan the next ${days === 7 ? 7 : 14} posts`}
          </button>
        </div>
      </div>

      {pillars.length > 0 && (
        <ul className="mt-2.5 grid gap-1.5 sm:grid-cols-2 lg:grid-cols-4">
          {balance.rows.map((row) => {
            const pct = row.target ? Math.min(100, Math.round((row.planned / Math.max(1, row.target)) * 100)) : row.planned ? 100 : 0;
            const on = focused === row.pillar.id;
            return (
              <li key={row.pillar.id}>
                <button
                  type="button"
                  onClick={() => onFocus?.(on ? null : row.pillar.id)}
                  aria-pressed={on}
                  title={row.pillar.why || undefined}
                  className={
                    "w-full rounded-lg border px-2.5 py-2 text-left transition " +
                    (on ? "border-ink/40 bg-elevated" : "border-line-soft hover:bg-elevated/60")
                  }
                >
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="truncate text-xs font-medium">{row.pillar.name}</span>
                    <span className="shrink-0 text-[11px] text-ink-muted">
                      {row.planned}/{row.target}
                    </span>
                  </div>
                  <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-black/40">
                    <div
                      className={"h-full rounded-full transition-all " + (row.starved ? "bg-amber-400/70" : "bg-ink/60")}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                  <p className="mt-1 text-[10.5px] text-ink-muted">
                    {row.pillar.share}% of posting
                    {row.starved ? ` · ${row.gap} short` : ""}
                  </p>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
