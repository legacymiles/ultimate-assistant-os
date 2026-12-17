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
    <nav aria-label="EA Lab sections" data-rail="ea-lab" className="flex shrink-0 flex-wrap gap-2.5 px-4 pb-5">
      {SECTIONS.map((s) => {
        const on = current === s.id;
        const n = counts[s.id];
        return (
          <button
            key={s.id}
            onClick={() => onPick(s.id)}
            aria-current={on ? "page" : undefined}
            // The hint used to be a tooltip, so the accessibility tree had to
            // be given an aria-label to announce anything useful. Now that it
            // is printed under the label, an aria-label would only override
            // what is already on screen — a name nobody can see.
            // Large on purpose: the Obvious Features Law. A rail the owner has
            // to look for is the same as a feature that is not there.
            className={`flex shrink-0 items-center gap-2.5 rounded-[15px] border px-3.5 py-3 text-[15px] font-semibold transition ${
              on
                ? "ea-chip-on"
                : "ea-glass text-ink-muted hover:text-ink"
            }`}
          >
            <span aria-hidden className="grid h-[26px] w-[26px] place-items-center rounded-[9px] bg-white/[0.08] text-[15px]">
              {s.icon}
            </span>
            <span className="flex flex-col items-start leading-tight">
              {s.label}
              <span className="hidden text-[15px] font-normal text-ink-faint xl:block">{s.hint}</span>
            </span>
            {n !== undefined && (
              <span className={`rounded-[7px] px-[7px] py-1 font-mono text-[15px] font-semibold tabular-nums ${on ? "bg-white/20 text-white" : "bg-white/10 text-ink-muted"}`}>
                {n}
              </span>
            )}
          </button>
        );
      })}
    </nav>
  );
}
