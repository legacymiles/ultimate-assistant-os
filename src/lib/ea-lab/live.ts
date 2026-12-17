// ---------------------------------------------------------------------------
// EA Lab — what is true right now, as opposed to what a backtest said.
//
// Three things live here, and they are the same idea three times over: a
// number only means something next to the number it should be compared with.
//
//   Live P/L        a balance is a fact; a balance next to this morning's
//                   balance is information.
//   Paper trading   a rating is a claim about the past; a rating next to two
//                   weeks on a live demo feed is a reason to risk money.
//   Claim vs result what a Telegram group says it made, next to what your own
//                   tester measured. That gap is the most useful number in
//                   this whole app for deciding whom to trust.
//
// Pure: samples and times are handed in, never read from a clock or a disk.
// ---------------------------------------------------------------------------

import type { AccountState } from "./accounts";

// --- live P/L ---------------------------------------------------------------

/** One reading of an account, written by the runner each time the reporter speaks. */
export interface AccountSample {
  at: number;
  balance: number;
  equity: number;
}

export interface Change {
  amount: number;
  /** Against the opening equity. Null when that opening figure was zero. */
  pct: number | null;
  /** The reading this was measured from, so the UI can say "since 00:04". */
  since: number;
}

/**
 * Midnight before `now`, in the owner's own offset rather than UTC.
 *
 * `tzOffsetMinutes` is the UTC OFFSET — New York is -300, Berlin is +60. Note
 * this is the opposite sign to JavaScript's own `getTimezoneOffset()`, which
 * returns +300 for New York; call sites pass `-new Date().getTimezoneOffset()`.
 */
export function startOfDay(now: number, tzOffsetMinutes = 0): number {
  const local = now + tzOffsetMinutes * 60_000;
  const d = new Date(local);
  const localMidnight = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
  return localMidnight - tzOffsetMinutes * 60_000;
}

/**
 * Change since a moment, measured from the LAST reading at or before it.
 *
 * Taking the last-before rather than the first-after matters on a Monday: the
 * first reading after midnight may be hours old if the terminal was asleep
 * over the weekend, and measuring from it would silently report a weekend gap
 * as Monday's profit.
 */
export function changeSince(
  samples: readonly AccountSample[],
  from: number,
  current: AccountState | null | undefined,
): Change | null {
  if (!current || samples.length === 0) return null;
  const ordered = [...samples].sort((a, b) => a.at - b.at);
  const opening = [...ordered].reverse().find((s) => s.at <= from) ?? ordered[0];
  // A sample taken after the window we were asked about cannot open it.
  if (opening.at > from && ordered[0].at > from) {
    // The account has no history reaching back that far. Saying nothing is
    // honest; saying "+0.00%" would read as "flat today", which is a claim.
    return null;
  }
  const amount = current.equity - opening.equity;
  return {
    amount,
    pct: opening.equity !== 0 ? (amount / opening.equity) * 100 : null,
    since: opening.at,
  };
}

export const dayChange = (
  samples: readonly AccountSample[],
  current: AccountState | null | undefined,
  now: number,
  tzOffsetMinutes = 0,
) => changeSince(samples, startOfDay(now, tzOffsetMinutes), current);

/** Keep the series small and even: one reading an hour, plus everything recent. */
export function thinSamples(samples: readonly AccountSample[], now: number, keepDays = 30): AccountSample[] {
  const cutoff = now - keepDays * 86_400_000;
  const kept = new Map<number, AccountSample>();
  for (const s of [...samples].sort((a, b) => a.at - b.at)) {
    if (s.at < cutoff) continue;
    // Recent readings are kept whole; older ones collapse to one an hour.
    const bucket = now - s.at < 86_400_000 ? s.at : Math.floor(s.at / 3_600_000);
    kept.set(bucket, s);
  }
  return [...kept.values()].sort((a, b) => a.at - b.at);
}

// --- paper trading ----------------------------------------------------------

/**
 * The rule the owner asked for: a bot the scout recommends goes on a demo
 * account first and stays there, so what reaches the "worth real money" list
 * has faced a live feed rather than a tester.
 */
export interface PaperPolicy {
  /** How long a paper trade has to run before it counts. Two weeks by default. */
  days: number;
  /** Put scout picks on a demo account without being asked. */
  autoStart: boolean;
  /** Which demo account they go on. */
  demoAccountId: string | null;
}

export const DEFAULT_PAPER_POLICY: PaperPolicy = { days: 14, autoStart: false, demoAccountId: null };

export type PaperVerdict = "never-run" | "running" | "passed" | "failed" | "stopped-early";

export interface PaperRun {
  eaId: string;
  accountId: string;
  startedAt: number;
  status: "running" | "stopped" | "failed";
  returnPct?: number;
  stoppedAt?: number;
}

export interface PaperStatus {
  verdict: PaperVerdict;
  /** Whole days elapsed. */
  days: number;
  daysRequired: number;
  returnPct: number | null;
  /** One sentence for the screen. */
  summary: string;
}

export function paperStatus(
  runs: readonly PaperRun[],
  eaId: string,
  policy: PaperPolicy,
  now: number,
): PaperStatus {
  const mine = runs.filter((r) => r.eaId === eaId).sort((a, b) => b.startedAt - a.startedAt);
  if (mine.length === 0) {
    return {
      verdict: "never-run", days: 0, daysRequired: policy.days, returnPct: null,
      summary: `Never paper traded. ${policy.days} days on a demo account is what it needs before real money.`,
    };
  }
  const r = mine[0];
  const end = r.stoppedAt ?? now;
  const days = Math.floor((end - r.startedAt) / 86_400_000);
  const ret = r.returnPct ?? null;

  if (r.status === "failed") {
    return { verdict: "failed", days, daysRequired: policy.days, returnPct: ret, summary: "The paper trade failed to run." };
  }
  if (r.status === "running") {
    return {
      verdict: "running", days, daysRequired: policy.days, returnPct: ret,
      summary: `Day ${days} of ${policy.days} on ${r.accountId}${ret === null ? "" : `, ${ret >= 0 ? "+" : ""}${ret.toFixed(1)}% so far`}.`,
    };
  }
  if (days < policy.days) {
    return {
      verdict: "stopped-early", days, daysRequired: policy.days, returnPct: ret,
      summary: `Stopped after ${days} day${days === 1 ? "" : "s"} of ${policy.days}, so it does not count yet.`,
    };
  }
  // A completed run of full length. Losing money over the required window is
  // a fail: the whole point of the gate is that it can be failed.
  const passed = (ret ?? 0) >= 0;
  return {
    verdict: passed ? "passed" : "failed",
    days, daysRequired: policy.days, returnPct: ret,
    summary: passed
      ? `Passed: ${days} days on a live demo feed, ${ret === null ? "flat" : `${ret >= 0 ? "+" : ""}${ret.toFixed(1)}%`}.`
      : `Failed: ${days} days on a live demo feed and it lost ${Math.abs(ret ?? 0).toFixed(1)}%.`,
  };
}

/** May this bot go near real money? The paper trade is the last gate before the arm. */
export function clearedForReal(status: PaperStatus): { ok: boolean; reason?: string } {
  if (status.verdict === "passed") return { ok: true };
  return { ok: false, reason: status.summary };
}

// --- group claim vs your result ----------------------------------------------

export interface ClaimComparison {
  claimedPct: number | null;
  measuredPct: number | null;
  /** How many times larger the claim is than what you measured. Null when either is missing. */
  overstatedBy: number | null;
  tone: "unverified" | "agrees" | "overstated" | "wildly-overstated" | "understated";
  summary: string;
}

/**
 * Put the group's number next to yours.
 *
 * `measuredPct` must come from an OUT-OF-SAMPLE run. Comparing a group's claim
 * against an in-sample result would flatter both of them: the in-sample figure
 * is itself a kind of claim.
 */
export function claimVsResult(claimedPct: number | null, measuredPct: number | null): ClaimComparison {
  if (claimedPct === null && measuredPct === null) {
    return { claimedPct, measuredPct, overstatedBy: null, tone: "unverified", summary: "No claim, and nothing measured yet." };
  }
  if (measuredPct === null) {
    return {
      claimedPct, measuredPct, overstatedBy: null, tone: "unverified",
      summary: `The group claims ${claimedPct!.toFixed(0)}%. You have not measured it, so that is all it is — a claim.`,
    };
  }
  if (claimedPct === null) {
    return {
      claimedPct, measuredPct, overstatedBy: null, tone: "unverified",
      summary: `Nobody claimed a figure. Your own out-of-sample run returned ${measuredPct >= 0 ? "+" : ""}${measuredPct.toFixed(1)}%.`,
    };
  }

  // A claim measured against a LOSS is not a ratio; it is a different category,
  // and dividing by a negative would print a cheerfully wrong small number.
  if (measuredPct <= 0) {
    return {
      claimedPct, measuredPct, overstatedBy: null, tone: "wildly-overstated",
      summary: `The group claims ${claimedPct.toFixed(0)}%. Your out-of-sample run LOST ${Math.abs(measuredPct).toFixed(1)}%.`,
    };
  }

  const ratio = claimedPct / measuredPct;
  if (ratio >= 5) {
    return {
      claimedPct, measuredPct, overstatedBy: ratio, tone: "wildly-overstated",
      summary: `The group claims ${claimedPct.toFixed(0)}%. You measured ${measuredPct.toFixed(1)}% — ${ratio.toFixed(0)}× smaller.`,
    };
  }
  if (ratio >= 1.5) {
    return {
      claimedPct, measuredPct, overstatedBy: ratio, tone: "overstated",
      summary: `The group claims ${claimedPct.toFixed(0)}%, you measured ${measuredPct.toFixed(1)}% — overstated about ${ratio.toFixed(1)}×.`,
    };
  }
  if (ratio <= 0.8) {
    return {
      claimedPct, measuredPct, overstatedBy: ratio, tone: "understated",
      summary: `You measured ${measuredPct.toFixed(1)}%, better than the ${claimedPct.toFixed(0)}% claimed. Worth a second look at why.`,
    };
  }
  return {
    claimedPct, measuredPct, overstatedBy: ratio, tone: "agrees",
    summary: `The claim of ${claimedPct.toFixed(0)}% and your ${measuredPct.toFixed(1)}% broadly agree. Rare, and a point in its favour.`,
  };
}
