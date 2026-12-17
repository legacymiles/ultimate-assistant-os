"use client";

// ---------------------------------------------------------------------------
// Everything EA Lab knows, in one hook.
//
// The bench already had its own loader; this adds the sheet half — accounts,
// their live readings, forward tests — and keeps them on the same poll, so the
// header, the table and the sheet can never disagree about whether the runner
// is up.
// ---------------------------------------------------------------------------

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  loadAll, health, accounts as fetchAccounts, forwardTests,
  type EaView, type Health, type ForwardTest,
} from "@/lib/ea-lab/client";
import type { TradingAccount, AccountState } from "@/lib/ea-lab/accounts";
import type { AccountSample, PaperRun } from "@/lib/ea-lab/live";
import { paperStatus, DEFAULT_PAPER_POLICY, claimVsResult } from "@/lib/ea-lab/live";
import { dailyPicks, libraryCandidate, type Candidate, type ScoutResult } from "@/lib/ea-lab/scout";
import type { ModelQuality } from "@/lib/ea-lab/types";

/**
 * How the run was modelled, in the words the scout and the sheet both match
 * on. rating.ts's TIER_LABEL says "good" and "high fidelity", which read
 * well on a badge but cannot be told apart by a rule looking for real ticks.
 */
export function qualityWords(m: ModelQuality): string {
  switch (m.kind) {
    case "real-ticks": return "real ticks";
    case "every-tick": return `every tick ${Math.round(m.percent)}%`;
    case "control-points": return `control points ${Math.round(m.percent)}%`;
    case "open-prices": return `open prices ${Math.round(m.percent)}%`;
    default: return "unknown quality";
  }
}

export interface Lab {
  views: EaView[] | null;
  hp: Health | null;
  down: boolean;
  accounts: TradingAccount[];
  states: Map<string, AccountState>;
  samples: Map<string, AccountSample[]>;
  forward: ForwardTest[];
  scout: ScoutResult | null;
  refresh: () => Promise<void>;
  /** This browser's UTC offset, in the sign ./live and ./scout agree on. */
  tz: number;
}

/** A finished or running forward test, read as the paper-trade record it is. */
const asPaperRun = (t: ForwardTest): PaperRun => ({
  eaId: t.eaId,
  accountId: t.accountId,
  startedAt: t.startedAt,
  status: t.status === "running" ? "running" : t.status === "failed" ? "failed" : "stopped",
  returnPct: t.returnPct,
  stoppedAt: t.status === "running" ? undefined : t.lastSeen ?? undefined,
});

export function useLab(): Lab {
  const [views, setViews] = useState<EaView[] | null>(null);
  const [hp, setHp] = useState<Health | null>(null);
  const [down, setDown] = useState(false);
  const [accountList, setAccountList] = useState<TradingAccount[]>([]);
  const [states, setStates] = useState<Map<string, AccountState>>(new Map());
  const [samples, setSamples] = useState<Map<string, AccountSample[]>>(new Map());
  const [forward, setForward] = useState<ForwardTest[]>([]);
  const tz = useRef(-new Date().getTimezoneOffset()).current;

  const refresh = useCallback(async (signal?: AbortSignal) => {
    try {
      setHp(await health(signal));
      setDown(false);
    } catch {
      setDown(true);
      setViews([]);
      return;
    }
    // Each of these is allowed to fail on its own: an account store that will
    // not read must not blank the bench, and vice versa.
    const [v, a, f] = await Promise.allSettled([
      loadAll(signal), fetchAccounts(signal), forwardTests(signal),
    ]);
    if (v.status === "fulfilled") setViews(v.value);
    if (a.status === "fulfilled") {
      setAccountList(a.value.accounts);
      setStates(new Map(Object.entries(a.value.states ?? {})));
      setSamples(new Map(Object.entries(a.value.samples ?? {})));
    }
    if (f.status === "fulfilled") setForward(f.value);
  }, []);

  useEffect(() => {
    const ac = new AbortController();
    refresh(ac.signal);
    const t = setInterval(() => refresh(ac.signal), 15_000);
    return () => { ac.abort(); clearInterval(t); };
  }, [refresh]);

  // Today's two picks, built from what the bench actually knows.
  const scout = useMemo<ScoutResult | null>(() => {
    if (!views) return null;
    const runs = forward.map(asPaperRun);
    const candidates: Candidate[] = views.map((v): Candidate => {
      const best = v.runs.find((r) => r.sample === "out-of-sample") ?? v.runs[0];
      const paper = paperStatus(runs, v.ea.id, DEFAULT_PAPER_POLICY, Date.now());
      const naked = best?.exposure.maxNakedLots ?? null;
      const base = best?.exposure.baseLot ?? 0;
      // rating.blocked is deliberately NOT passed as blocked: "Not tested yet"
      // is the reason to back the thing, not to skip it.
      return libraryCandidate({
        id: v.ea.id,
        name: v.ea.name,
        score: v.rating.score,
        compileError: v.ea.compileError,
        nakedMultiple: naked !== null && base > 0 ? naked / base : null,
        riskScore: best?.exposure.riskScore ?? null,
        strategy: v.classification?.strategy ?? null,
        quality: best ? qualityWords(best.modelQuality) : null,
        tested: v.runs.length > 0,
        forwardTested: paper.verdict === "passed" || paper.verdict === "failed",
        forwardRunning: paper.verdict === "running",
        addedAt: v.ea.addedAt,
      });
    });
    return dailyPicks(candidates, Date.now(), { tzOffsetMinutes: tz });
  }, [views, forward, tz]);

  return {
    views, hp, down, accounts: accountList, states, samples, forward, scout, tz,
    refresh: useCallback(() => refresh(), [refresh]),
  };
}

export { claimVsResult };
