"use client";

// Bots currently facing a live feed, and the paper-trade record that decides
// whether any of them is allowed near real money.

import { BorderBeam } from "@/components/ui/border-beam";
import type { ForwardTest } from "@/lib/ea-lab/client";
import type { PaperStatus } from "@/lib/ea-lab/live";

const VERDICT_TONE: Record<PaperStatus["verdict"], string> = {
  passed: "border-emerald-500/30 bg-emerald-500/[0.08] text-emerald-300",
  running: "border-teal-500/30 bg-teal-500/[0.08] text-teal-300",
  failed: "border-rose-500/30 bg-rose-500/[0.08] text-rose-300",
  "stopped-early": "border-amber-500/30 bg-amber-500/[0.08] text-amber-300",
  "never-run": "border-line bg-white/[0.04] text-ink-faint",
};

export function Forward({ tests, paper, onStop, busy }: {
  tests: ForwardTest[];
  /** Per EA id, how its paper trading stands. */
  paper: Map<string, PaperStatus>;
  onStop: (id: string) => void;
  busy?: boolean;
}) {
  const running = tests.filter((t) => t.status === "running");
  const finished = tests.filter((t) => t.status !== "running");

  if (tests.length === 0) {
    return (
      <div className="rounded-2xl border border-line bg-panel/70 p-8 text-center backdrop-blur-xl">
        <p className="text-[15px] font-medium text-ink">Nothing is forward testing yet.</p>
        <p className="mx-auto mt-2 max-w-prose text-[13.5px] leading-relaxed text-ink-muted">
          A backtest says what a bot did to the past. A forward test puts it on a live demo feed with a real spread and
          real fills, which is the only thing that settles the argument. Start one from Today’s picks, or from any bot
          on the bench.
        </p>
      </div>
    );
  }

  return (
    <div className="min-h-0 flex-1 space-y-5 overflow-auto pb-2">
      {running.length > 0 && (
        <section>
          <h4 className="mb-2 text-[11.5px] font-medium uppercase tracking-wide text-ink-muted">Running now</h4>
          <div className="grid gap-4 lg:grid-cols-2">
            {running.map((t) => {
              const p = paper.get(t.eaId);
              const ret = t.returnPct;
              return (
                <article key={t.id} className="relative overflow-hidden rounded-2xl border border-line bg-panel/70 p-5 backdrop-blur-xl">
                  <BorderBeam size={110} duration={8} colorFrom="#2dd4bf" colorTo="#5b8cff" />
                  <div className="flex items-start gap-3">
                    <div className="min-w-0 flex-1">
                      <h3 className="truncate text-[16px] font-semibold tracking-tight text-ink">{t.eaName}</h3>
                      <div className="mt-1 font-mono text-[12px] text-ink-faint">
                        {t.accountLabel} · {t.symbol} {t.timeframe} · {t.platform.toUpperCase()}
                      </div>
                    </div>
                    <div className={`shrink-0 text-right text-[22px] font-semibold tabular-nums ${
                      ret === undefined ? "text-ink-faint" : ret >= 0 ? "text-emerald-400" : "text-rose-400"
                    }`}>
                      {ret === undefined ? "—" : `${ret > 0 ? "+" : ""}${ret.toFixed(2)}%`}
                    </div>
                  </div>

                  {p && (
                    <div className={`mt-3.5 rounded-xl border px-3.5 py-2.5 text-[13px] leading-relaxed ${VERDICT_TONE[p.verdict]}`}>
                      {p.summary}
                    </div>
                  )}

                  {t.lastSeen === null && (
                    <p className="mt-3 text-[13px] leading-relaxed text-amber-300">
                      The terminal started but has not reported in yet. That takes a minute or two.
                    </p>
                  )}

                  <button onClick={() => onStop(t.id)} disabled={busy}
                    className="mt-4 rounded-xl border border-line px-4 py-2 text-[13.5px] text-ink-muted transition hover:bg-white/[0.07] hover:text-ink disabled:opacity-40">
                    Stop and free the terminal
                  </button>
                </article>
              );
            })}
          </div>
        </section>
      )}

      {finished.length > 0 && (
        <section>
          <h4 className="mb-2 text-[11.5px] font-medium uppercase tracking-wide text-ink-muted">Finished</h4>
          <ul className="divide-y divide-line-soft overflow-hidden rounded-2xl border border-line bg-panel/70 backdrop-blur-xl">
            {finished.map((t) => (
              <li key={t.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3 text-[13.5px]">
                <span className="min-w-0 flex-1 truncate font-medium text-ink">{t.eaName}</span>
                <span className="shrink-0 text-ink-faint">{t.accountLabel}</span>
                <span className="shrink-0 text-ink-faint">{t.days ?? 0} d</span>
                <span className={`shrink-0 tabular-nums ${
                  t.returnPct === undefined ? "text-ink-faint" : t.returnPct >= 0 ? "text-emerald-400" : "text-rose-400"
                }`}>
                  {t.returnPct === undefined ? "—" : `${t.returnPct > 0 ? "+" : ""}${t.returnPct.toFixed(2)}%`}
                </span>
                {t.error && <span className="w-full text-[13px] text-rose-300">{t.error}</span>}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
