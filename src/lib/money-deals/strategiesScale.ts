// ---------------------------------------------------------------------------
// Deal Scout › Strategies — the scale the scoreboard draws on: a log dollar
// axis from $1 to $150K (entry costs run from $1 land-bank lots to $120K
// flips, so a straight axis would crush every cheap strategy into one pixel),
// the cash dial's detents, and the plain-words fit line for a playbook.
// ---------------------------------------------------------------------------

import { fitsBudget, type PropertyCategory } from "./categories";

export const AXIS_MAX = 150_000;
const LMAX = Math.log10(AXIS_MAX);

export const CASH_MIN = 500;
export const CASH_MAX = 150_000;
/** The dial's notches; arrow keys and the − / + buttons step between them. */
export const CASH_DETENTS = [500, 1_000, 2_500, 5_000, 10_000, 25_000, 50_000, 100_000, 150_000];

/** Where a dollar figure sits on the axis, 0-100 %. */
export function axisPct(n: number): number {
  return Math.max(0, Math.min(100, (Math.log10(Math.max(1, n)) / LMAX) * 100));
}

/** The dollar figure at a point on the axis. */
export function axisValue(pct: number): number {
  return Math.pow(10, (Math.max(0, Math.min(100, pct)) / 100) * LMAX);
}

/** Round to two significant figures (12,345 → 12,000) and keep inside the dial's range. */
export function niceCash(n: number): number {
  if (!Number.isFinite(n) || n <= 0) return CASH_MIN;
  const p = Math.pow(10, Math.floor(Math.log10(n)) - 1);
  return Math.max(CASH_MIN, Math.min(CASH_MAX, Math.round(n / p) * p));
}

/** The next detent up (dir 1) or down (dir -1) from any amount. */
export function stepCash(cash: number, dir: 1 | -1): number {
  if (dir > 0) return CASH_DETENTS.find((d) => d > cash + 0.5) ?? CASH_DETENTS[CASH_DETENTS.length - 1];
  return [...CASH_DETENTS].reverse().find((d) => d < cash - 0.5) ?? CASH_DETENTS[0];
}

/** 0-1 along the dial's arc for an amount (log between the first and last detent). */
export function dialFraction(cash: number): number {
  const lo = Math.log10(CASH_MIN);
  const hi = Math.log10(CASH_MAX);
  return Math.max(0, Math.min(1, (Math.log10(Math.max(1, cash)) - lo) / (hi - lo)));
}

export function dialCash(fraction: number): number {
  const lo = Math.log10(CASH_MIN);
  const hi = Math.log10(CASH_MAX);
  return Math.pow(10, lo + Math.max(0, Math.min(1, fraction)) * (hi - lo));
}

export const usd0 = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`;

/** "$5K", "$120K", "$500", "$1". */
export function kUsd(n: number): string {
  return n >= 1000 ? `$${(n / 1000).toLocaleString("en-US", { maximumFractionDigits: 1 })}K` : `$${Math.round(n)}`;
}

/** The sentence under a playbook's title: can this cash start it? */
export function fitLine(c: PropertyCategory, cash: number): string {
  const mid = (c.entry[0] + c.entry[1]) / 2;
  const f = fitsBudget(c, cash);
  if (f === "fits") return `${usd0(cash)} covers the middle of this range (${usd0(mid)}) — you can start.`;
  if (f === "stretch") return `${usd0(cash)} gets you in at the low end (${usd0(c.entry[0])}); the middle is ${usd0(mid)}.`;
  return `Starts at ${usd0(c.entry[0])} — ${usd0(c.entry[0] - cash)} more than you have.`;
}

export const PAYOFF_LABEL: Record<PropertyCategory["payoff"], string> = {
  interest: "Interest",
  resale: "Resale",
  rent: "Monthly rent",
  "resale-or-rent": "Resale or rent",
};
