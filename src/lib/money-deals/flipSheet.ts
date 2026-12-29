// ---------------------------------------------------------------------------
// The one-item flip sheet, pure: the numbers a person types, the cost rail
// (where the sale price goes: bid, premium + tax, transport + repairs, fees,
// profit), its ruler, the target-return detents and the verdict in words.
// Every money figure comes from math.ts itemFlip so the sheet, the feed and
// the pipeline can never disagree.
// ---------------------------------------------------------------------------

import { SELL_CHANNELS, itemFlip, usd, type ItemFlipResult, type SellChannel } from "./math";

export interface FlipNumbers {
  /** Winning bid or asking price. */
  ask: number;
  /** What the same thing sold for. 0 = not known yet. */
  resale: number;
  premiumPct: number;
  taxPct: number;
  transport: number;
  repairs: number;
  days: number;
}

/** The detents on the target-return dial, percent. */
export const TARGETS = [20, 30, 50, 100] as const;

export function flipOf(n: FlipNumbers, channel: SellChannel, target = 30): ItemFlipResult {
  return itemFlip(
    { ask: n.ask, resale: n.resale, buyerPremiumPct: n.premiumPct, taxPct: n.taxPct, transport: n.transport, repairs: n.repairs, channel, days: n.days },
    target,
  );
}

export type RailId = "bid" | "premium" | "transport" | "fees" | "profit";

export interface RailSeg {
  id: RailId;
  label: string;
  value: number;
  /** Width, percent of the rail. */
  pct: number;
}

export interface Rail {
  /** Dollars the full rail stands for: the resale, or the cost when it loses. */
  total: number;
  segs: RailSeg[];
  /** Where the "sells ~" mark sits, percent. */
  resaleAt: number;
  profit: number;
}

export function costRail(n: FlipNumbers, channel: SellChannel): Rail {
  const premium = (n.ask * n.premiumPct) / 100;
  const tax = ((n.ask + premium) * n.taxPct) / 100;
  const extras = n.transport + n.repairs;
  const fees = n.resale > 0 ? (n.resale * channel.pct) / 100 + channel.flat : 0;
  const cost = n.ask + premium + tax + extras;
  const profit = n.resale - fees - cost;
  const total = Math.max(n.resale, cost + fees, 1);
  const seg = (id: RailId, label: string, value: number): RailSeg => ({ id, label, value, pct: (Math.max(0, value) / total) * 100 });
  return {
    total,
    profit,
    resaleAt: (n.resale / total) * 100,
    segs: [
      seg("bid", "Bid", n.ask),
      seg("premium", n.taxPct > 0 ? "Premium + tax" : "Premium", premium + tax),
      seg("transport", n.repairs > 0 ? "Transport + repairs" : "Transport", extras),
      seg("fees", "Fees", fees),
      seg("profit", "Profit", Math.max(0, profit)),
    ],
  };
}

export interface Tick {
  at: number;
  major: boolean;
  label: string | null;
}

/** Ruler ticks under the rail: a step that gives 5-40 ticks, a label on every fifth. */
export function railTicks(total: number): Tick[] {
  const step = total > 200_000 ? 50_000 : total > 40_000 ? 10_000 : total > 8_000 ? 1_000 : total > 2_000 ? 500 : total > 400 ? 100 : 10;
  const major = step * 5;
  const out: Tick[] = [];
  for (let v = 0; v <= total + 0.5; v += step) {
    const at = (v / total) * 100;
    const isMajor = v % major === 0;
    out.push({ at, major: isMajor, label: isMajor && at < 97 ? (v >= 1000 ? `$${v / 1000}k` : `$${v}`) : null });
  }
  return out;
}

const GRADE_WORDS: Record<ItemFlipResult["grade"], string> = {
  A: "doubles your money",
  B: "makes 50% or more",
  C: "makes 25% or more",
  D: "makes a thin margin",
  F: "loses money",
};

export function roiText(roi: number): string {
  return roi >= 9999 ? "∞" : `${roi}%`;
}

/** The verdict sentence under the sheet. */
export function flipVerdict(n: FlipNumbers, channel: SellChannel, target: number): string {
  if (!(n.resale > 0)) return "No resale yet — type a sold price, or ask for an estimate, and the verdict appears.";
  const m = flipOf(n, channel, target);
  const worst = Math.min(...SELL_CHANNELS.map((c) => flipOf(n, c, target).profit));
  let s = `Grade ${m.grade} — ${GRADE_WORDS[m.grade]} (ROI ${roiText(m.roiPct)}). `;
  s +=
    m.profit > 0
      ? worst > 0
        ? `Even the costliest exit still clears ${usd(worst)}.`
        : "Some exits lose money — pick the channel carefully."
      : "Lower the bid or find a better resale before you bid.";
  if (n.ask > m.maxBid) s += ` Your bid is over the max bid for ${target}%.`;
  return s;
}

/** "$5,000", "5000", "5k", "12.5%" → a number; null when it is not one. */
export function parseAmount(raw: string): number | null {
  const t = raw.trim().replace(/[$,%\s]/g, "");
  if (!t) return null;
  const m = t.match(/^(\d+(?:\.\d+)?)(k|K)?$/);
  if (!m) return null;
  const n = Number(m[1]) * (m[2] ? 1000 : 1);
  return Number.isFinite(n) ? n : null;
}
