// ---------------------------------------------------------------------------
// How much of the month's free talking is left.
//
// Anam's free plan is 30 minutes a month with no overage: run them out and it
// refuses to start a session rather than charging. That is a good failure, but
// a silent one — you would find out by pressing Talk and getting nothing. So
// the hub counts the seconds itself and says what is left before you start.
//
// This is the hub's own count, not Anam's. It can only ever be an estimate:
// Anam is the one that bills, a session opened on another device is not seen
// here, and a tab that dies takes its last few seconds with it. So it is
// deliberately PESSIMISTIC — a session is counted from the moment it opens,
// and a half-finished one counts whole seconds — and the page says it is an
// estimate rather than a balance. Being wrong in the direction of "you have
// less than you think" costs nothing; the other direction is the one that
// surprises you.
// ---------------------------------------------------------------------------

import { FREE_PLAN } from "./anam";

/** The month a moment falls in, as YYYY-MM in UTC. Anam's month, not a rolling window. */
export function monthKey(at: number = Date.now()): string {
  const d = new Date(at);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

export interface MinutesDoc {
  /** Seconds used, per month key. Older months are dropped on write. */
  used: Record<string, number>;
}

export const EMPTY: MinutesDoc = { used: {} };

/** Anything off the wire, made safe. A broken doc must read as "nothing used". */
export function normalize(raw: unknown): MinutesDoc {
  const used: Record<string, number> = {};
  const from = (raw as MinutesDoc | null)?.used;
  if (from && typeof from === "object") {
    for (const [k, v] of Object.entries(from)) {
      if (/^\d{4}-\d{2}$/.test(k) && typeof v === "number" && Number.isFinite(v) && v > 0) {
        used[k] = Math.round(v);
      }
    }
  }
  return { used };
}

/** Seconds used in the month containing `at`. */
export function usedSeconds(doc: MinutesDoc, at: number = Date.now()): number {
  return doc.used[monthKey(at)] ?? 0;
}

/** Seconds of free talking left this month, never below zero. */
export function leftSeconds(doc: MinutesDoc, at: number = Date.now()): number {
  return Math.max(0, FREE_PLAN.minutesPerMonth * 60 - usedSeconds(doc, at));
}

/** Minutes left, rounded DOWN: 29.9 left is "29", because 30 would be a promise. */
export function leftMinutes(doc: MinutesDoc, at: number = Date.now()): number {
  return Math.floor(leftSeconds(doc, at) / 60);
}

/** Is there enough left to be worth starting? */
export function canStart(doc: MinutesDoc, at: number = Date.now()): boolean {
  return leftSeconds(doc, at) > 0;
}

/**
 * Add a session's seconds. Keeps only the last two months, so the document
 * cannot grow without bound; nothing reads further back than this month.
 */
export function addSeconds(doc: MinutesDoc, seconds: number, at: number = Date.now()): MinutesDoc {
  const add = Math.max(0, Math.round(Number.isFinite(seconds) ? seconds : 0));
  const key = monthKey(at);
  const keep = new Set([key, monthKey(new Date(at).setUTCDate(0))]);
  const used: Record<string, number> = {};
  for (const [k, v] of Object.entries(doc.used)) if (keep.has(k)) used[k] = v;
  used[key] = (used[key] ?? 0) + add;
  return { used };
}

/** What the page says about the month, in the owner's words. */
export function minutesLine(doc: MinutesDoc, at: number = Date.now()): string {
  const left = leftMinutes(doc, at);
  if (leftSeconds(doc, at) <= 0) {
    return "No free minutes left this month. They come back at the start of next month — and nothing was charged.";
  }
  if (left < 1) return "Under a minute of free talking left this month.";
  // Nothing used yet reads badly as "about 30 of 30": say it plainly instead.
  if (usedSeconds(doc, at) <= 0) {
    return `All ${FREE_PLAN.minutesPerMonth} free minutes are still there this month.`;
  }
  return `About ${left} of this month's ${FREE_PLAN.minutesPerMonth} free minutes left.`;
}
