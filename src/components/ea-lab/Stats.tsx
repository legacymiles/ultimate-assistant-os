"use client";

// The four figures worth seeing before anything else, with the numbers rolling
// to their new value when a test lands — so the bench reads as alive without
// anyone watching a log.

import { NumberTicker } from "@/components/ui/number-ticker";

export interface Stat {
  key: string;
  label: string;
  value: number | null;
  /** Drawn after the number: "×", "%", "h". */
  suffix?: string;
  prefix?: string;
  decimals?: number;
  detail: string;
  tone?: "good" | "warn" | "bad";
  /** Shown instead of the number when there is nothing measured. */
  empty?: string;
}

const TONE = {
  good: "text-emerald-400",
  warn: "text-amber-400",
  bad: "text-rose-400",
} as const;

export function Stats({ stats }: { stats: Stat[] }) {
  return (
    <div className="grid shrink-0 grid-cols-2 gap-3 px-4 pb-3 lg:grid-cols-4">
      {stats.map((s) => (
        <div key={s.key} className="rounded-2xl border border-line bg-panel/70 px-4 py-3.5 backdrop-blur-xl">
          <div className="text-[12.5px] text-ink-muted">{s.label}</div>
          <div className={`mt-1.5 text-[28px] font-semibold leading-none tracking-tight tabular-nums ${s.tone ? TONE[s.tone] : "text-ink"}`}>
            {s.value === null ? (
              <span className="text-[19px] font-normal text-ink-faint">{s.empty ?? "—"}</span>
            ) : (
              <>
                {s.prefix}
                <NumberTicker value={s.value} decimalPlaces={s.decimals ?? 0} className="text-inherit" />
                {s.suffix}
              </>
            )}
          </div>
          <div className="mt-1.5 text-[12px] text-ink-faint">{s.detail}</div>
        </div>
      ))}
    </div>
  );
}
