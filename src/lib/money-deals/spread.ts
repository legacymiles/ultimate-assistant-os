// ---------------------------------------------------------------------------
// The spread field on Deals › flip finder, pure: where a lot sits when cost is
// one axis and "how many times over it resells" is the other, the grade bands,
// the same-profit curves, and the lot ranking the feed uses.
//
// Both axes are logarithmic: cost runs $10 → $100k, the multiple 1× → 6×.
// With a local cash sale (no fees) the multiple IS 1 + ROI, so the bands are
// exact against math.ts itemFlip: ≥ 2× = grade A, ≥ 1.5× = B, ≥ 1.25× = C.
// ---------------------------------------------------------------------------

export const SPREAD = { minCost: 10, maxCost: 100_000, maxMult: 6 } as const;

const DECADES = Math.log10(SPREAD.maxCost) - Math.log10(SPREAD.minCost);

/** Across, 0-100 (percent of the field's width). */
export function spreadX(cost: number): number {
  const c = Math.min(SPREAD.maxCost, Math.max(SPREAD.minCost, Number.isFinite(cost) ? cost : SPREAD.minCost));
  return ((Math.log10(c) - Math.log10(SPREAD.minCost)) / DECADES) * 100;
}

/** Down from the top, 0-100 (percent of the field's height); 1× is the floor. */
export function spreadY(mult: number): number {
  const m = Math.min(SPREAD.maxMult, Math.max(1, Number.isFinite(mult) ? mult : SPREAD.maxMult));
  return 100 - (Math.log(m) / Math.log(SPREAD.maxMult)) * 100;
}

/** Resale ÷ all-in cost; a free thing with no cost sits at the top of the field. */
export function spreadMultiple(cost: number, resale: number): number {
  if (!(resale > 0)) return 0;
  if (!(cost > 0)) return SPREAD.maxMult;
  return resale / cost;
}

/** A dashed same-profit curve (multiple = 1 + profit / cost) in a 1000×1000 box. */
export function isoProfitPath(profit: number, steps = 60): string {
  let d = "";
  for (let i = 0; i <= steps; i++) {
    const cost = Math.pow(10, Math.log10(SPREAD.minCost) + (i / steps) * DECADES);
    const m = 1 + profit / cost;
    if (m > SPREAD.maxMult) continue;
    d += `${d ? "L" : "M"}${(spreadX(cost) * 10).toFixed(1)} ${(spreadY(m) * 10).toFixed(1)}`;
  }
  return d;
}

export const GRADE_BANDS = [
  { grade: "A", from: SPREAD.maxMult, to: 2, label: "Grade A · doubles or better" },
  { grade: "B", from: 2, to: 1.5, label: "B · 50%+" },
  { grade: "C", from: 1.5, to: 1.25, label: "C" },
] as const;

export const X_TICKS = [10, 100, 1_000, 10_000, 100_000].map((v) => ({ value: v, at: spreadX(v), label: compactUsd(v) }));
export const Y_TICKS = [1, 1.5, 2, 3, 6].map((m) => ({ value: m, at: spreadY(m), label: `${m}×` }));
export const Y_GRID = [1.25, 1.5, 2, 3, 4, 6].map(spreadY);

/** "$1.2k", "$15k", "$250", "-$40". */
export function compactUsd(n: number): string {
  const sign = n < 0 ? "-" : "";
  const a = Math.abs(n);
  if (a >= 1_000_000) return `${sign}$${(a / 1_000_000).toFixed(1).replace(/\.0$/, "")}M`;
  if (a >= 1_000) return `${sign}$${(a / 1_000).toFixed(a >= 10_000 ? 0 : 1).replace(/\.0$/, "")}k`;
  return `${sign}$${Math.round(a)}`;
}

export type LotSort = "ppd" | "profit" | "ends" | "bid";

export const LOT_SORTS: { id: LotSort; label: string; hint: string }[] = [
  { id: "ppd", label: "Profit per day", hint: "money ÷ days tied up" },
  { id: "profit", label: "Biggest profit", hint: "after all costs" },
  { id: "ends", label: "Ends soonest", hint: "bid before it closes" },
  { id: "bid", label: "Lowest bid", hint: "cheapest to get in" },
];

export interface Rankable {
  price: number | null;
  ends: string | null;
  profit: number | null;
  profitPerDay: number | null;
}

/**
 * Rank lots. Lots with a known number come first, best first; lots without
 * one keep their feed order underneath (never pushed up by a guess).
 */
export function sortLots<T extends Rankable>(rows: T[], by: LotSort): T[] {
  const indexed = rows.map((r, i) => ({ r, i }));
  const key = (r: T): number | null => {
    if (by === "ppd") return r.profitPerDay == null ? null : -r.profitPerDay;
    if (by === "profit") return r.profit == null ? null : -r.profit;
    if (by === "bid") return r.price;
    if (!r.ends) return null;
    const t = Date.parse(r.ends);
    return Number.isFinite(t) ? t : null;
  };
  return indexed
    .sort((a, b) => {
      const ka = key(a.r);
      const kb = key(b.r);
      if (ka == null && kb == null) return a.i - b.i;
      if (ka == null) return 1;
      if (kb == null) return -1;
      return ka - kb || a.i - b.i;
    })
    .map((x) => x.r);
}
