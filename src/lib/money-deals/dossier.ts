// ---------------------------------------------------------------------------
// Deal dossier, pure: the calculator's starting numbers for one deal (only what
// is known — an unknown is 0 and the screen asks for it), the BRRRR read-out,
// the risk check in plain words, the value altimeter's scale, and a schematic
// floor plan drawn from the real bed and bath count.
// ---------------------------------------------------------------------------

import { categoryById } from "./categories";
import type { FloodRead } from "./feeds";
import { RENTAL_DEFAULTS, rental, type RentalResult } from "./math";

export interface CalcInputs {
  price: number;
  /** After-repair value; starts at the deal's estimated value, 0 when unknown. */
  arv: number;
  /** The owner's repair estimate; never guessed, starts at 0. */
  repairs: number;
  rule: number;
  months: number;
  ltv: number;
  rent: number;
  down: number;
  rate: number;
  vac: number;
  maint: number;
  mgmt: number;
  /** Yearly tax; 0 = rental() uses its 1.2%-of-price estimate. */
  tax: number;
}

export function startInputs(d: {
  price: number;
  value: number | null;
  rent: number | null;
}): CalcInputs {
  return {
    price: Math.max(0, d.price || 0),
    arv: d.value && d.value > 0 ? d.value : 0,
    repairs: 0,
    rule: 70,
    months: 6,
    ltv: 75,
    rent: d.rent && d.rent > 0 ? d.rent : 0,
    down: RENTAL_DEFAULTS.downPct,
    rate: RENTAL_DEFAULTS.ratePct,
    vac: RENTAL_DEFAULTS.vacancyPct,
    maint: RENTAL_DEFAULTS.maintenancePct,
    mgmt: RENTAL_DEFAULTS.managementPct,
    tax: 0,
  };
}

/** Limits for each input, so the +/− buttons and typing can never make nonsense. */
export const INPUT_LIMITS: Record<
  keyof CalcInputs,
  [min: number, max: number]
> = {
  price: [0, 50_000_000],
  arv: [0, 50_000_000],
  repairs: [0, 10_000_000],
  rule: [50, 90],
  months: [1, 36],
  ltv: [50, 85],
  rent: [0, 100_000],
  down: [0, 100],
  rate: [0, 20],
  vac: [0, 50],
  maint: [0, 50],
  mgmt: [0, 30],
  tax: [0, 1_000_000],
};

export function clampInput(k: keyof CalcInputs, n: number): number {
  const [lo, hi] = INPUT_LIMITS[k];
  if (!Number.isFinite(n)) return lo;
  return Math.round(Math.min(hi, Math.max(lo, n)) * 100) / 100;
}

/** "$1,250", "7.5%", "120k" typed by a person → a number, or null when nothing numeric was typed. */
export function parseTyped(raw: string): number | null {
  const s = raw
    .trim()
    .toLowerCase()
    .replace(/[$,%\s]/g, "");
  const m = s.match(/^(\d+(?:\.\d+)?)(k|m)?$/);
  if (!m) return null;
  const n =
    Number(m[1]) * (m[2] === "k" ? 1_000 : m[2] === "m" ? 1_000_000 : 1);
  return Number.isFinite(n) ? n : null;
}

export interface BrrrrResult {
  /** Buy + 3% closing + rehab. */
  cashIn: number;
  /** The refinance loan at LTV of the appraised value. */
  loan: number;
  /** Cash that stays in the deal after the refinance (negative = money back). */
  left: number;
  /** The rental on the new loan. */
  after: RentalResult;
}

export function brrrr(v: CalcInputs): BrrrrResult {
  const cashIn = Math.round(v.price + v.price * 0.03 + v.repairs);
  const loan = Math.round((v.arv * v.ltv) / 100);
  const after = rental({
    price: v.arv,
    rent: v.rent,
    downPct: 100 - v.ltv,
    ratePct: v.rate,
    vacancyPct: v.vac,
    maintenancePct: v.maint,
    managementPct: v.mgmt,
    taxYear: v.tax,
  });
  return { cashIn, loan, left: cashIn - loan, after };
}

/** The rental on the all-in basis (price + repairs), the dossier's cash-flow fact. */
export function rentalOf(v: CalcInputs): RentalResult {
  return rental({
    price: v.price + v.repairs,
    rent: v.rent,
    downPct: v.down,
    ratePct: v.rate,
    vacancyPct: v.vac,
    maintenancePct: v.maint,
    managementPct: v.mgmt,
    taxYear: v.tax,
  });
}

export interface RiskLine {
  text: string;
  from: "flood" | "listing" | "strategy";
}

/** The risk check: a high flood risk first, then what the listing itself warns of, then the strategy's own risks. */
export function riskLines(
  category: string,
  flags: string[] = [],
  flood: FloodRead | null = null,
): RiskLine[] {
  const out: RiskLine[] = [];
  const seen = new Set<string>();
  const add = (text: string, from: RiskLine["from"]) => {
    const key = text.trim().toLowerCase();
    if (!key || seen.has(key)) return;
    seen.add(key);
    out.push({ text: text.trim(), from });
  };
  if (flood?.highRisk) add(flood.plain, "flood");
  for (const f of flags) add(f, "listing");
  for (const r of categoryById(category)?.risks ?? []) add(r, "strategy");
  if (flood && !flood.highRisk) add(flood.plain, "flood");
  return out;
}

/** The altimeter's dollar scale: a round top above every marker, and a tick every step. */
export function altScale(values: number[]): {
  top: number;
  step: number;
  ticks: number[];
} {
  const hi = Math.max(
    10_000,
    ...values.filter((n) => Number.isFinite(n)).map((n) => n * 1.08),
  );
  const raw = hi / 7;
  const mag = Math.pow(10, Math.floor(Math.log10(raw)));
  const step =
    [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? 10 * mag;
  const top = Math.ceil(hi / step) * step;
  const ticks: number[] = [];
  for (let k = 0; k <= top + 1e-6; k += step) ticks.push(Math.round(k));
  return { top, step, ticks };
}

/** "61K", "1.2M", "500" — a tick label. */
export function tickLabel(n: number): string {
  if (n >= 1_000_000) return `${Math.round(n / 100_000) / 10}M`;
  if (n >= 1_000) return `${Math.round(n / 100) / 10}K`;
  return String(Math.round(n));
}

export interface PlanRoom {
  x: number;
  y: number;
  w: number;
  h: number;
  label: string;
}

/**
 * A schematic plan in a 400×240 box from the bed and bath count only — the
 * living room and kitchen across the front, beds and baths across the back.
 * It shows how many rooms there are, never the real layout or sizes.
 */
export function planRooms(beds: number, baths: number): PlanRoom[] {
  const nb = Math.max(0, Math.min(6, Math.round(beds)));
  const nba = Math.max(0, Math.min(4, Math.ceil(baths)));
  const X = 60;
  const Y = 30;
  const W = 280;
  const H = 180;
  const front = Math.round(H * 0.5);
  const rooms: PlanRoom[] = [
    { x: X, y: Y, w: Math.round(W * 0.55), h: front, label: "LIVING" },
    {
      x: X + Math.round(W * 0.55),
      y: Y,
      w: W - Math.round(W * 0.55),
      h: front,
      label: "KITCHEN",
    },
  ];
  const back = [
    ...Array.from({ length: nb }, (_, i) => `BED ${i + 1}`),
    ...Array.from({ length: nba }, (_, i) =>
      nba > 1 ? `BATH ${i + 1}` : "BATH",
    ),
  ];
  if (back.length) {
    // Baths are narrower than bedrooms.
    const weights = back.map((l) => (l.startsWith("BATH") ? 0.6 : 1));
    const sum = weights.reduce((a, b) => a + b, 0);
    let x = X;
    back.forEach((label, i) => {
      const w =
        i === back.length - 1 ? X + W - x : Math.round((W * weights[i]) / sum);
      rooms.push({ x, y: Y + front, w, h: H - front, label });
      x += w;
    });
  }
  return rooms;
}
