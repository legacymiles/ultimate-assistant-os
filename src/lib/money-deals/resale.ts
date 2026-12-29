// ---------------------------------------------------------------------------
// "What does this sell for used?" — the flip finder's resale estimate.
//
// No free API gives sold prices (eBay, TruckPaper and KBB refuse servers,
// measured 2026-12-27), so the estimate is an AI read of the item, ALWAYS
// labelled as an estimate with a range, and every estimate carries the links
// where the owner checks real sold listings before bidding. Never stored as a
// fact: the flip sheet shows it as "est." until the owner types a real comp.
// ---------------------------------------------------------------------------

export interface Resale {
  low: number;
  high: number;
  typical: number;
  /** One plain sentence: why that range (year, condition, what moves the price). */
  why: string;
  /** Where to check sold prices for this kind of thing. */
  checks: { name: string; url: string }[];
  reader: "ai" | "none";
}

const pos = (v: unknown): number | null => {
  const n = typeof v === "string" ? Number(v.replace(/[$,\s]/g, "")) : Number(v);
  return Number.isFinite(n) && n > 0 ? Math.round(n) : null;
};

/** Sold-price searches that work in a browser for any item title. */
export function soldChecks(title: string): { name: string; url: string }[] {
  const q = encodeURIComponent(title.trim().slice(0, 80));
  const out = [
    { name: "eBay sold listings", url: `https://www.ebay.com/sch/i.html?_nkw=${q}&LH_Sold=1&LH_Complete=1` },
    { name: "Facebook Marketplace", url: `https://www.facebook.com/marketplace/search/?query=${q}` },
  ];
  if (/\b(truck|trailer|tractor|semi|dump|flatbed|reefer|box truck|van)\b/i.test(title)) {
    out.push({ name: "TruckPaper", url: `https://www.truckpaper.com/listings/search?keywords=${q}` });
  }
  if (/\b(excavator|loader|dozer|skid steer|backhoe|forklift|mower|generator|compressor|equipment)\b/i.test(title)) {
    out.push({ name: "MachineryTrader", url: `https://www.machinerytrader.com/listings/search?keywords=${q}` });
  }
  if (/\b(car|sedan|suv|pickup|ford|chevy|chevrolet|dodge|ram|toyota|honda|nissan|jeep|gmc)\b/i.test(title)) {
    out.push({ name: "Kelley Blue Book", url: "https://www.kbb.com/whats-my-car-worth/" });
  }
  return out;
}

/** Read the AI's JSON into a Resale, or null when it gave nothing usable. */
export function normalizeResale(raw: unknown, title: string): Resale | null {
  const r = (raw ?? {}) as Record<string, unknown>;
  let low = pos(r.low), high = pos(r.high), typical = pos(r.typical);
  if (!typical && low && high) typical = Math.round((low + high) / 2);
  if (!typical) return null;
  low = low ?? Math.round(typical * 0.8);
  high = high ?? Math.round(typical * 1.2);
  if (low > high) [low, high] = [high, low];
  typical = Math.min(Math.max(typical, low), high);
  const why = typeof r.why === "string" && r.why.trim() ? r.why.trim().slice(0, 240) : "Typical used price for this kind of item.";
  return { low, high, typical, why, checks: soldChecks(title), reader: "ai" };
}

export const RESALE_PROMPT = `You estimate what one used item sells for in the United States today, sold between private buyers or at a dealer, in the condition described.
Answer ONLY with JSON: {"low": number, "high": number, "typical": number, "why": "one plain sentence naming what drives the price"}.
Whole US dollars. If the item is too vague to price, answer {"typical": 0}.`;
