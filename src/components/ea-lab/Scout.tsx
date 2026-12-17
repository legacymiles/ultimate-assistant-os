"use client";

// Today's two picks, with the reasoning shown. A recommendation you cannot
// argue with is one you cannot trust, so every pick carries its "why", the
// runners-up are listed, and so is everything that was held back and the
// reason it was.

import { BorderBeam } from "@/components/ui/border-beam";
import type { ScoutResult, Pick } from "@/lib/ea-lab/scout";
import type { ClaimComparison } from "@/lib/ea-lab/live";

const ACTION_WORDS = {
  backtest: { verb: "Backtest it", line: "measure it" },
  "forward-test": { verb: "Start forward test", line: "run it on a demo" },
} as const;

export function Scout({ scout, claims, onAct, busy }: {
  scout: ScoutResult | null;
  /** Per EA id, how the group's claim compares to the measured result. */
  claims?: Map<string, ClaimComparison>;
  onAct: (pick: Pick) => void;
  busy?: boolean;
}) {
  if (!scout) return <div className="p-8 text-center text-[13.5px] text-ink-muted">Working out today’s picks…</div>;

  return (
    <div className="min-h-0 flex-1 space-y-5 overflow-auto pb-2">
      {scout.picks.length === 0 ? (
        <div className="rounded-2xl border border-line bg-panel/70 p-8 text-center backdrop-blur-xl">
          <p className="text-[15px] font-medium text-ink">No picks today, and that is the honest answer.</p>
          <p className="mx-auto mt-2 max-w-prose text-[13.5px] leading-relaxed text-ink-muted">
            Everything in the library is either already running, already measured, or held back for a reason below.
            Drop a new EA in the inbox and it will have something to recommend.
          </p>
        </div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {scout.picks.map((p, i) => {
            const words = ACTION_WORDS[p.action];
            const claim = claims?.get(p.candidate.id);
            return (
              <article key={p.candidate.id} className="relative overflow-hidden rounded-2xl border border-line bg-panel/70 p-5 backdrop-blur-xl">
                <BorderBeam size={120} duration={9} delay={i * 4} colorFrom="#2dd4bf" colorTo="#5b8cff" />
                <div className="font-mono text-[11.5px] uppercase tracking-[0.14em] text-brand">
                  Pick {String(i + 1).padStart(2, "0")} · {words.line}
                </div>
                <h3 className="mt-2 text-[17px] font-semibold tracking-tight text-ink">{p.candidate.name}</h3>
                <div className="mt-1 font-mono text-[12px] text-ink-faint">
                  {[p.candidate.strategy, p.candidate.quality, `confidence ${p.confidence}`].filter(Boolean).join(" · ")}
                </div>

                <ul className="mt-3.5 space-y-1.5">
                  {p.why.map((w) => (
                    <li key={w} className="flex gap-2 text-[13.5px] leading-relaxed text-ink-muted">
                      <span aria-hidden className="mt-[7px] h-[5px] w-[5px] shrink-0 rounded-full bg-brand" />
                      <span>{w}</span>
                    </li>
                  ))}
                </ul>

                {claim && claim.tone !== "unverified" && (
                  <p className={`mt-3.5 rounded-xl border px-3.5 py-2.5 text-[13px] leading-relaxed ${
                    claim.tone === "agrees" || claim.tone === "understated"
                      ? "border-emerald-500/30 bg-emerald-500/[0.08] text-ink-muted"
                      : "border-rose-500/30 bg-rose-500/[0.08] text-ink-muted"
                  }`}>
                    {claim.summary}
                  </p>
                )}

                <button
                  onClick={() => onAct(p)}
                  disabled={busy}
                  className="mt-4 w-full rounded-xl bg-brand px-4 py-2.5 text-[13.5px] font-medium text-white transition hover:bg-brand-2 disabled:opacity-40"
                >
                  {words.verb}
                </button>
              </article>
            );
          })}
        </div>
      )}

      {scout.runnersUp.length > 0 && (
        <section>
          <h4 className="mb-2 text-[11.5px] font-medium uppercase tracking-wide text-ink-muted">Next in line</h4>
          <ul className="divide-y divide-line-soft overflow-hidden rounded-2xl border border-line bg-panel/70 backdrop-blur-xl">
            {scout.runnersUp.map((p) => (
              <li key={p.candidate.id} className="flex items-center gap-3 px-4 py-2.5 text-[13.5px]">
                <span className="min-w-0 flex-1 truncate text-ink">{p.candidate.name}</span>
                <span className="shrink-0 text-ink-faint">{ACTION_WORDS[p.action].line}</span>
                <span className="shrink-0 font-mono text-[12px] tabular-nums text-ink-faint">{p.confidence}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {scout.held.length > 0 && (
        <section>
          <h4 className="mb-2 text-[11.5px] font-medium uppercase tracking-wide text-ink-muted">
            Held back ({scout.held.length}) — and why
          </h4>
          <ul className="divide-y divide-line-soft overflow-hidden rounded-2xl border border-line bg-panel/70 backdrop-blur-xl">
            {scout.held.map((h) => (
              <li key={h.name} className="px-4 py-2.5">
                <div className="text-[13.5px] font-medium text-ink">{h.name}</div>
                <div className="mt-0.5 text-[13px] leading-relaxed text-ink-muted">{h.reason}</div>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
