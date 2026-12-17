"use client";

// The Feature Rail. Every section of the bench is named here, visible, with
// its count — the owner should never have to find out that forward tests or
// the scout exist. Nothing lives behind a menu.

import type { ReactNode } from "react";

export type Section = "bench" | "sheet" | "accounts" | "forward" | "scout";

export const SECTIONS: { id: Section; label: string; icon: ReactNode; hint: string }[] = [
  { id: "sheet", label: "Sheet", icon: "▤", hint: "accounts and bots on one grid" },
  { id: "bench", label: "Bench", icon: "▣", hint: "every bot, measured" },
  { id: "accounts", label: "Accounts", icon: "◉", hint: "what the bench can sign in to" },
  { id: "forward", label: "Forward tests", icon: "▶", hint: "bots on a live demo feed" },
  { id: "scout", label: "Today's 2 picks", icon: "★", hint: "what to try, and why" },
];

export function Rail({ current, counts, onPick }: {
  current: Section;
  counts: Partial<Record<Section, number>>;
  onPick: (s: Section) => void;
}) {
  return (
    <nav aria-label="EA Lab sections" className="flex shrink-0 gap-2 overflow-x-auto px-4 pb-3">
      {SECTIONS.map((s) => {
        const on = current === s.id;
        const n = counts[s.id];
        return (
          <button
            key={s.id}
            onClick={() => onPick(s.id)}
            aria-current={on ? "page" : undefined}
            title={s.hint}
            // Without this the accessibility tree announced the hint alone —
            // "what to try, and why" with no mention of the picks.
            aria-label={`${s.label} — ${s.hint}`}
            className={`flex shrink-0 items-center gap-2.5 rounded-xl border px-4 py-2.5 text-[14px] font-medium transition ${
              on
                ? "border-brand/45 bg-brand/15 text-ink shadow-[0_0_22px_-8px_var(--color-brand)]"
                : "border-line bg-white/[0.03] text-ink-muted hover:bg-white/[0.07] hover:text-ink"
            }`}
          >
            <span aria-hidden className="grid h-[22px] w-[22px] place-items-center rounded-md bg-white/[0.07] text-[12px]">
              {s.icon}
            </span>
            {s.label}
            {n !== undefined && (
              <span className="rounded-md bg-white/[0.06] px-1.5 font-mono text-[11.5px] tabular-nums text-ink-faint">
                {n}
              </span>
            )}
          </button>
        );
      })}
    </nav>
  );
}
