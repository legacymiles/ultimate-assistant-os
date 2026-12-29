// ---------------------------------------------------------------------------
// The sourcing desk's rules. Pure: no React, no fetch, no store.
//
// Everything a decision rests on is worked out here and tested, because the
// owner is about to spend real money on the answer: what a piece really costs
// landed, what the margin really is, which supplier is really worth trusting,
// and which of the three lanes - Cheapest, Best quality, Best value - a product
// wins. The UI only shows what this file returns.
//
// Two rules that are easy to get wrong and expensive to get wrong:
//   * The cheapest row is almost never the best one, so `caveats` names what
//     you give up for the low number instead of letting the sort imply there
//     is nothing to give up.
//   * The owner's own rating outranks every marketplace star, because they
//     held the garment and the marketplace did not.
// ---------------------------------------------------------------------------

import {
  CATEGORIES,
  DEFAULT_COSTING,
  EMPTY_DOC,
  FREIGHT,
  MARKETS,
  SAMPLE_LADDER,
  type Category,
  type Costing,
  type Freight,
  type Lane,
  type Maker,
  type Market,
  type Message,
  type PricePoint,
  type Product,
  type Purchase,
  type Sample,
  type SampleStatus,
  type SourcingDoc,
  type Vendor,
  type Verdict,
} from "./types";

export * from "./types";

const now = () => new Date().toISOString();
const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));
const num = (v: unknown, fallback = 0) => (typeof v === "number" && Number.isFinite(v) ? v : fallback);
const str = (v: unknown, fallback = "") => (typeof v === "string" ? v : fallback);

/** Short, readable, collision-proof enough for one person's desk. */
export function newId(prefix: string, taken: { id: string }[] = []): string {
  const used = new Set(taken.map((t) => t.id));
  for (let i = 0; i < 1000; i++) {
    const id = `${prefix}-${Math.random().toString(36).slice(2, 8)}`;
    if (!used.has(id)) return id;
  }
  return `${prefix}-${Date.now().toString(36)}`;
}

export const marketLabel = (m: Market) => MARKETS.find((x) => x.id === m)?.label ?? "Other";
export const categoryLabel = (c: Category) => CATEGORIES.find((x) => x.id === c)?.label ?? "Other";
export const gsmTarget = (c: Category) => CATEGORIES.find((x) => x.id === c)?.gsmTarget ?? 300;
export const freightOf = (f: Freight) => FREIGHT.find((x) => x.id === f) ?? FREIGHT[0];

/** Cents to "$12.34". The only place money becomes a string. */
export function money(cents: number | undefined): string {
  if (cents === undefined || !Number.isFinite(cents)) return "—";
  return `$${(cents / 100).toFixed(2)}`;
}

/** "$12.34" / "12.34" / "12" / 12.34 -> cents. Returns null when it is not money. */
export function parseMoney(v: unknown): number | null {
  if (typeof v === "number" && Number.isFinite(v)) return Math.round(v * 100);
  const m = String(v ?? "").replace(/[^0-9.]/g, "");
  if (!m || !/^\d*\.?\d+$/.test(m)) return null;
  return Math.round(parseFloat(m) * 100);
}

// --- Fabric ---------------------------------------------------------------

/**
 * How much of the fabric is natural fibre, 0-1, read out of what the vendor
 * wrote: "80/20 cotton-poly", "100% cotton french terry", "95/5 cotton-spandex".
 *
 * Returns null when the text says nothing measurable, so "unknown" never
 * scores the same as "we checked and it is poly".
 */
export function cottonShare(fabric?: string): number | null {
  const text = (fabric ?? "").toLowerCase();
  if (!text.trim()) return null;
  const natural = /cotton|wool|linen|bamboo|cashmere|hemp|silk/.test(text);
  const synthetic = /poly|acrylic|nylon|spandex|elastane|viscose|rayon/.test(text);
  if (!natural && !synthetic) return null;

  const pct = text.match(/(\d{1,3})\s*%/g)?.map((p) => parseInt(p, 10)) ?? [];
  const split = text.match(/(\d{1,3})\s*\/\s*(\d{1,3})/);

  if (pct.length === 1 && /100\s*%/.test(text)) return natural && !synthetic ? 1 : 0;
  if (split) {
    const [a, b] = [parseInt(split[1], 10), parseInt(split[2], 10)];
    if (a + b >= 95 && a + b <= 105) {
      // The first number belongs to whichever fibre is named first.
      const naturalFirst = text.search(/cotton|wool|linen|bamboo|cashmere|hemp|silk/);
      const synthFirst = text.search(/poly|acrylic|nylon|spandex|elastane|viscose|rayon/);
      if (naturalFirst >= 0 && synthFirst >= 0) return (naturalFirst < synthFirst ? a : b) / 100;
      if (naturalFirst >= 0) return a / 100;
      return b / 100;
    }
  }
  if (natural && !synthetic) return 0.95;
  if (synthetic && !natural) return 0.05;
  return 0.5;
}

// --- Landed cost ----------------------------------------------------------

export interface Landed {
  /** Cents per piece, the price the vendor asks. */
  unitCents: number;
  /** Cents per piece of freight - quoted if the vendor gave one, else estimated. */
  shipCents: number;
  /** True when shipCents is our estimate, not the vendor's quote. */
  shipEstimated: boolean;
  dutyCents: number;
  feesCents: number;
  /** The fixed per-order cost, spread over qty. */
  overheadCents: number;
  /** What one piece really costs on your table. */
  landedCents: number;
  /** What the whole order costs. */
  orderCents: number;
  /** The quantity this was worked out for - never below the product's MOQ. */
  qty: number;
  /** True when the owner's planned quantity is under the vendor's MOQ. */
  underMoq: boolean;
}

/**
 * What a piece really costs, landed.
 *
 *   unit + freight + duty + fees + (fixed order costs / qty)
 *
 * Duty and fees are charged on the goods value, which is what customs and the
 * payment processor actually look at. Quantity is lifted to the MOQ, because
 * you cannot buy 10 from a vendor who sells 100 - and `underMoq` says so
 * rather than quietly pretending you can.
 */
export function landedCost(p: Product, costing: Costing = DEFAULT_COSTING): Landed {
  const wanted = Math.max(1, Math.round(num(costing.qty, DEFAULT_COSTING.qty)));
  const moq = Math.max(1, Math.round(num(p.moq, 1)));
  const qty = Math.max(wanted, moq);
  const unitCents = Math.max(0, Math.round(num(p.unitCents)));

  const quoted = p.shipCents !== undefined && Number.isFinite(p.shipCents);
  const perKg = freightOf(costing.freight).perKgCents;
  const estimated = Math.round(num(p.weightKg, 0.55) * perKg);
  const shipCents = quoted ? Math.max(0, Math.round(num(p.shipCents))) : estimated;

  const dutyCents = Math.round((unitCents * clamp(num(costing.dutyPct), 0, 100)) / 100);
  const feesCents = Math.round((unitCents * clamp(num(costing.feesPct), 0, 100)) / 100);
  const overheadCents = Math.round(Math.max(0, num(costing.perOrderCents)) / qty);

  const landedCents = unitCents + shipCents + dutyCents + feesCents + overheadCents;
  return {
    unitCents,
    shipCents,
    shipEstimated: !quoted,
    dutyCents,
    feesCents,
    overheadCents,
    landedCents,
    orderCents: landedCents * qty,
    qty,
    underMoq: wanted < moq,
  };
}

export interface Margin {
  retailCents: number;
  landedCents: number;
  profitCents: number;
  /** Profit as a percentage of the retail price. */
  marginPct: number;
  /** Retail divided by landed, e.g. 3.2x. */
  multiple: number;
}

/** What you keep. Retail falls back to a 3x keystone so a new row still shows something true. */
export function margin(p: Product, costing: Costing = DEFAULT_COSTING): Margin {
  const { landedCents } = landedCost(p, costing);
  const retailCents = Math.max(0, Math.round(num(p.retailCents, landedCents * 3)));
  const profitCents = retailCents - landedCents;
  return {
    retailCents,
    landedCents,
    profitCents,
    marginPct: retailCents > 0 ? Math.round((profitCents / retailCents) * 100) : 0,
    multiple: landedCents > 0 ? Math.round((retailCents / landedCents) * 10) / 10 : 0,
  };
}

/** A sensible retail price: keystone 3x landed, rounded to the usual .99. */
export function suggestRetail(p: Product, costing: Costing = DEFAULT_COSTING): number {
  const { landedCents } = landedCost(p, costing);
  const target = landedCents * 3;
  const dollars = Math.max(1, Math.ceil(target / 100));
  return dollars * 100 - 1;
}

// --- Scores ---------------------------------------------------------------

const MAKER_POINTS: Record<Maker, number> = { factory: 20, trading: 4, unknown: 10 };

export interface Reliability {
  /** 0-100. */
  score: number;
  /** Why, in the owner's words, worst problem first. */
  reasons: string[];
  /** True when nothing but the owner's own orders could raise it further. */
  proven: boolean;
}

/**
 * How much a vendor has earned your trust, 0-100.
 *
 * Marketplace signals open the account; your own completed orders are what
 * actually fill it. A vendor you have bought from twice and rated well beats a
 * stranger with five gold stars, every time.
 */
export function reliability(v: Vendor, doc: Pick<SourcingDoc, "products" | "purchases" | "samples">): Reliability {
  const reasons: string[] = [];
  let score = 30;

  score += MAKER_POINTS[v.maker ?? "unknown"];
  if (v.maker === "trading") reasons.push("Trading company, not the factory - you are paying a middleman");
  if (v.maker === "unknown") reasons.push("Not known whether this is the factory or a reseller - ask them");

  const years = num(v.yearsActive, 0);
  score += clamp(years * 2, 0, 14);
  if (years && years < 2) reasons.push(`Only ${years} year${years === 1 ? "" : "s"} on the marketplace`);
  if (!years) reasons.push("Years active unknown");

  if (v.tradeAssurance) score += 8;
  else reasons.push("No trade assurance - your money is not protected by the marketplace");

  const rate = num(v.responseRate, 0);
  score += clamp((rate - 50) / 5, -6, 8);
  if (rate && rate < 70) reasons.push(`Answers only ${Math.round(rate)}% of messages`);

  const stars = num(v.reviewScore, 0);
  const count = num(v.reviewCount, 0);
  if (stars && count >= 5) score += clamp((stars - 3.5) * 8, -10, 10);
  if (count && count < 5) reasons.push(`Only ${count} review${count === 1 ? "" : "s"} to go on`);
  if (!count) reasons.push("No marketplace reviews yet");

  // The owner's own history. This is the half that really counts.
  const mine = doc.products.filter((p) => p.vendorId === v.id).map((p) => p.id);
  const arrived = doc.purchases.filter((o) => mine.includes(o.productId) && o.status === "arrived").length;
  const cancelled = doc.purchases.filter((o) => mine.includes(o.productId) && o.status === "cancelled").length;
  const judged = doc.samples.filter((s) => mine.includes(s.productId) && s.status === "judged");
  const liked = judged.filter((s) => num(s.rating, 0) >= 7).length;
  const rated = doc.products.filter((p) => p.vendorId === v.id && typeof p.myRating === "number");
  const reorder = doc.products.filter((p) => p.vendorId === v.id && p.reorder === true).length;
  const refused = doc.products.filter((p) => p.vendorId === v.id && p.reorder === false).length;

  score += clamp(arrived * 7, 0, 21);
  score += clamp(liked * 4, 0, 12);
  score += clamp(reorder * 5, 0, 15);
  score -= clamp(cancelled * 8, 0, 24);
  score -= clamp(refused * 10, 0, 30);

  if (refused) reasons.push(`You said you would not reorder ${refused} of their product${refused === 1 ? "" : "s"}`);
  if (cancelled) reasons.push(`${cancelled} order${cancelled === 1 ? "" : "s"} cancelled`);
  if (!arrived && !judged.length) reasons.push("You have never ordered or sampled from them");

  return {
    score: Math.round(clamp(score, 0, 100)),
    reasons,
    proven: arrived > 0 || rated.length > 0,
  };
}

export interface Quality {
  /** 0-100. */
  score: number;
  /** True when the owner's own rating is in it - then it is not a guess. */
  firsthand: boolean;
  /** What you give up at this price, worst first. Empty means nothing obvious. */
  caveats: string[];
}

/**
 * How good the garment is, 0-100.
 *
 * GSM against what that category should weigh, how much of it is natural
 * fibre, the marketplace reviews - and, when the owner has held it, their own
 * 1-10, which is weighted to dominate everything else.
 */
export function quality(p: Product, vendor?: Vendor): Quality {
  const caveats: string[] = [];
  let score = 50;

  const target = gsmTarget(p.category);
  const gsm = num(p.gsm, 0);
  if (gsm) {
    const ratio = gsm / target;
    score += clamp((ratio - 1) * 55, -28, 24);
    if (ratio < 0.8) caveats.push(`${gsm} GSM is thin for ${categoryLabel(p.category).toLowerCase()} - ${target} is the mark`);
    if (ratio >= 1.15) caveats.push(`${gsm} GSM is heavyweight - it costs more to ship`);
  } else {
    caveats.push("GSM not stated - ask before you order");
  }

  const cotton = cottonShare(p.fabric);
  if (cotton === null) caveats.push("Fabric composition not stated - ask for the spec sheet");
  else {
    score += clamp((cotton - 0.5) * 40, -20, 20);
    if (cotton <= 0.2) caveats.push("Mostly synthetic - it will pill and it will not feel premium");
  }

  const stars = num(p.reviewScore, 0);
  const count = num(p.reviewCount, 0);
  if (stars && count >= 5) score += clamp((stars - 4) * 10, -12, 10);

  if (vendor?.maker === "trading") caveats.push("Sold by a trading company - the real factory price is lower");

  // Firsthand beats everything: pull the score most of the way to what they said.
  const firsthand = typeof p.myRating === "number" && p.myRating > 0;
  if (firsthand) {
    const own = clamp(num(p.myRating), 1, 10) * 10;
    score = Math.round(score * 0.25 + own * 0.75);
    if (p.verdict === "dislike") caveats.unshift("You disliked this one");
    if (p.reorder === false) caveats.unshift("You said you would not order it again");
  } else if (!p.tested) {
    caveats.push("You have never tested this - sample it before a bulk order");
  }

  return { score: Math.round(clamp(score, 0, 100)), firsthand, caveats };
}

/**
 * Quality per dollar landed, normalised to 0-100 across the set being ranked.
 *
 * Done over the set rather than absolutely, because "good value" only means
 * anything next to the other quotes for the same garment.
 */
export function valueScores(rows: { qualityScore: number; landedCents: number }[]): number[] {
  const raw = rows.map((r) => (r.landedCents > 0 ? r.qualityScore / (r.landedCents / 100) : 0));
  const hi = Math.max(...raw, 0);
  const lo = Math.min(...raw.filter((n) => n > 0), hi);
  if (!hi) return raw.map(() => 0);
  return raw.map((n) => (n <= 0 ? 0 : Math.round(clamp(hi === lo ? 100 : ((n - lo) / (hi - lo)) * 85 + 15, 0, 100))));
}

export interface Row {
  product: Product;
  vendor: Vendor | null;
  landed: Landed;
  margin: Margin;
  quality: Quality;
  reliability: Reliability;
  /** 0-100 within this set. */
  valueScore: number;
  /** The lanes this row actually wins. Drawn as a stamp. */
  wins: Lane[];
}

export interface RankOptions {
  lane?: Lane;
  category?: Category | "all";
  market?: Market | "all";
  /** Only rows whose MOQ you can meet at this quantity. */
  maxMoq?: number;
  /** Only rows landing at or under this, in cents. */
  maxLandedCents?: number;
  /** Only rows at or over this GSM. */
  minGsm?: number;
  /** Only vendors at or over this reliability. */
  minReliability?: number;
  /** Only products you rated at or over this. */
  minMyRating?: number;
  /** Free text over vendor name, product name, fabric and notes. */
  q?: string;
}

/**
 * The manifest: every saved product scored, filtered and sorted by lane.
 *
 * The lane only changes the ORDER. Every row still carries every number, so
 * the cheap one and the good one are read side by side - which is the whole
 * reason the owner asked for three lanes instead of one sort.
 */
export function rank(doc: SourcingDoc, opts: RankOptions = {}): Row[] {
  const lane = opts.lane ?? "value";
  const costing = doc.costing ?? DEFAULT_COSTING;
  const vendorOf = new Map(doc.vendors.map((v) => [v.id, v]));
  const rel = new Map(doc.vendors.map((v) => [v.id, reliability(v, doc)]));

  let products = doc.products.slice();

  if (opts.category && opts.category !== "all") products = products.filter((p) => p.category === opts.category);
  if (opts.market && opts.market !== "all") products = products.filter((p) => vendorOf.get(p.vendorId)?.market === opts.market);
  if (opts.maxMoq !== undefined) products = products.filter((p) => num(p.moq, 1) <= opts.maxMoq!);
  if (opts.minGsm !== undefined) products = products.filter((p) => num(p.gsm, 0) >= opts.minGsm!);
  if (opts.minMyRating !== undefined) products = products.filter((p) => num(p.myRating, 0) >= opts.minMyRating!);
  if (opts.minReliability !== undefined) products = products.filter((p) => (rel.get(p.vendorId)?.score ?? 0) >= opts.minReliability!);

  if (opts.q?.trim()) {
    const needle = opts.q.trim().toLowerCase();
    products = products.filter((p) => {
      const v = vendorOf.get(p.vendorId);
      return [p.name, p.fabric, p.notes, v?.name, v?.city, categoryLabel(p.category)]
        .filter(Boolean)
        .some((s) => String(s).toLowerCase().includes(needle));
    });
  }

  const base = products.map((p) => {
    const vendor = vendorOf.get(p.vendorId) ?? null;
    return {
      product: p,
      vendor,
      landed: landedCost(p, costing),
      margin: margin(p, costing),
      quality: quality(p, vendor ?? undefined),
      reliability: rel.get(p.vendorId) ?? { score: 0, reasons: ["Vendor missing"], proven: false },
    };
  });

  if (opts.maxLandedCents !== undefined) {
    for (let i = base.length - 1; i >= 0; i--) if (base[i].landed.landedCents > opts.maxLandedCents) base.splice(i, 1);
  }

  const values = valueScores(base.map((r) => ({ qualityScore: r.quality.score, landedCents: r.landed.landedCents })));
  const rows: Row[] = base.map((r, i) => ({ ...r, valueScore: values[i], wins: [] as Lane[] }));

  // Who wins each lane, before sorting, so a stamp survives a re-sort.
  const best = (pick: (r: Row) => number) =>
    rows.reduce<Row | null>((winner, r) => (!winner || pick(r) > pick(winner) ? r : winner), null);
  const cheapest = rows.reduce<Row | null>((w, r) => (!w || r.landed.landedCents < w.landed.landedCents ? r : w), null);
  const finest = best((r) => r.quality.score);
  const bestValue = best((r) => r.valueScore);
  if (cheapest) cheapest.wins.push("cheapest");
  if (finest) finest.wins.push("quality");
  if (bestValue) bestValue.wins.push("value");

  const by: Record<Lane, (a: Row, b: Row) => number> = {
    cheapest: (a, b) => a.landed.landedCents - b.landed.landedCents || b.quality.score - a.quality.score,
    quality: (a, b) => b.quality.score - a.quality.score || a.landed.landedCents - b.landed.landedCents,
    value: (a, b) => b.valueScore - a.valueScore || a.landed.landedCents - b.landed.landedCents,
  };
  return rows.sort(by[lane]);
}

/** The rows pinned for side-by-side, in the order they were pinned. */
export function comparison(doc: SourcingDoc): Row[] {
  const all = rank(doc, { lane: "value" });
  return (doc.compare ?? []).map((id) => all.find((r) => r.product.id === id)).filter((r): r is Row => !!r);
}

/**
 * The one line that answers "which do I buy?" - said out loud, with the catch.
 */
export function verdictLine(rows: Row[]): string {
  if (!rows.length) return "Nothing saved yet. Tell the chat about a supplier and it lands here.";
  const cheap = rows.find((r) => r.wins.includes("cheapest"));
  const value = rows.find((r) => r.wins.includes("value"));
  if (!value) return "Saved, but nothing has a price yet.";
  if (cheap && cheap.product.id === value.product.id) {
    return `${value.vendor?.name ?? "This one"} is both the cheapest and the best value at ${money(value.landed.landedCents)} landed.`;
  }
  const gap = cheap ? value.landed.landedCents - cheap.landed.landedCents : 0;
  // The caveat is a whole sentence of its own ("280 GSM is thin for hoodies -
  // 400 is the mark"), so it gets its own sentence. Folding it in behind a
  // "which" produced "than Shantou, which 280 gsm is thin for hoodies".
  const give = cheap?.quality.caveats[0];
  const head = `Best value is ${value.vendor?.name ?? "—"} at ${money(value.landed.landedCents)} landed${
    cheap ? ` - ${money(gap)} more a piece than ${cheap.vendor?.name ?? "the cheapest"}` : ""
  }.`;
  return give ? `${head} The catch on the cheap one: ${give.charAt(0).toLowerCase()}${give.slice(1)}.` : head;
}

// --- The database -----------------------------------------------------------

/** Anything read off disk, made safe. A doc from an older build still opens. */
export function normalizeDoc(raw: unknown): SourcingDoc {
  const d = (raw ?? {}) as Partial<SourcingDoc>;
  const list = <T,>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : []);
  const costing = { ...DEFAULT_COSTING, ...(typeof d.costing === "object" && d.costing ? d.costing : {}) };

  const vendors = list<Vendor>(d.vendors)
    .filter((v) => v && typeof v.id === "string" && typeof v.name === "string")
    .map((v) => ({
      ...v,
      market: (MARKETS.some((m) => m.id === v.market) ? v.market : "other") as Market,
      maker: (["factory", "trading", "unknown"].includes(v.maker) ? v.maker : "unknown") as Maker,
      addedAt: str(v.addedAt, now()),
      updatedAt: str(v.updatedAt, str(v.addedAt, now())),
    }));

  const vendorIds = new Set(vendors.map((v) => v.id));
  const products = list<Product>(d.products)
    .filter((p) => p && typeof p.id === "string" && vendorIds.has(p.vendorId))
    .map((p) => ({
      ...p,
      name: str(p.name, "Untitled"),
      category: (CATEGORIES.some((c) => c.id === p.category) ? p.category : "other") as Category,
      unitCents: Math.max(0, Math.round(num(p.unitCents))),
      moq: Math.max(1, Math.round(num(p.moq, 1))),
      priceHistory: list<PricePoint>(p.priceHistory).filter((h) => h && typeof h.at === "string"),
      addedAt: str(p.addedAt, now()),
      updatedAt: str(p.updatedAt, str(p.addedAt, now())),
    }));

  const productIds = new Set(products.map((p) => p.id));
  return {
    v: 1,
    vendors,
    products,
    samples: list<Sample>(d.samples).filter((s) => s && productIds.has(s.productId) && SAMPLE_LADDER.concat("cancelled" as SampleStatus).includes(s.status)),
    purchases: list<Purchase>(d.purchases).filter((o) => o && productIds.has(o.productId)),
    messages: list<Message>(d.messages).filter((m) => m && vendorIds.has(m.vendorId) && typeof m.body === "string"),
    costing,
    compare: list<string>(d.compare).filter((id) => productIds.has(id)).slice(0, 4),
    updatedAt: str(d.updatedAt, now()),
  };
}

/** Keep the desk from growing without bound. Nothing the owner judged is dropped. */
export function prune(doc: SourcingDoc): SourcingDoc {
  const messages = doc.messages.slice(-500);
  const products = doc.products.map((p) => ({ ...p, priceHistory: p.priceHistory.slice(-40) }));
  return { ...doc, products, messages, updatedAt: now() };
}

/** Is this the same supplier the owner already saved, whatever they typed? */
export function matchVendor(doc: SourcingDoc, name: string, market?: Market): Vendor | null {
  const key = name.trim().toLowerCase().replace(/\b(co|ltd|limited|inc|company|factory|trading|garment|apparel|textile|knitwear)\b\.?/g, "").replace(/[^a-z0-9]/g, "");
  if (!key) return null;
  const same = (v: Vendor) =>
    v.name.trim().toLowerCase().replace(/\b(co|ltd|limited|inc|company|factory|trading|garment|apparel|textile|knitwear)\b\.?/g, "").replace(/[^a-z0-9]/g, "") === key;
  return doc.vendors.find((v) => same(v) && (!market || v.market === market)) ?? doc.vendors.find(same) ?? null;
}

export interface VendorInput extends Partial<Omit<Vendor, "id" | "addedAt" | "updatedAt">> {
  name: string;
}

/** Save a supplier. The same supplier twice updates the first one - never a duplicate. */
export function saveVendor(doc: SourcingDoc, input: VendorInput): { doc: SourcingDoc; vendor: Vendor } {
  const found = input.name ? matchVendor(doc, input.name, input.market) : null;
  if (found) {
    const vendor: Vendor = { ...found, ...input, id: found.id, addedAt: found.addedAt, updatedAt: now() };
    return { doc: { ...doc, vendors: doc.vendors.map((v) => (v.id === found.id ? vendor : v)) }, vendor };
  }
  const vendor: Vendor = {
    maker: "unknown",
    market: "alibaba",
    ...input,
    id: newId("v", doc.vendors),
    name: input.name.trim(),
    addedAt: now(),
    updatedAt: now(),
  };
  return { doc: { ...doc, vendors: [...doc.vendors, vendor] }, vendor };
}

export interface ProductInput extends Partial<Omit<Product, "id" | "vendorId" | "addedAt" | "updatedAt" | "priceHistory">> {
  name: string;
  vendorId: string;
}

/** Save a product under a vendor. A changed price is recorded, never overwritten. */
export function saveProduct(doc: SourcingDoc, input: ProductInput): { doc: SourcingDoc; product: Product } {
  if (!doc.vendors.some((v) => v.id === input.vendorId)) throw new Error("That vendor is not on the desk yet.");
  const found = doc.products.find(
    (p) => p.vendorId === input.vendorId && p.name.trim().toLowerCase() === input.name.trim().toLowerCase(),
  );

  if (found) {
    const changed = input.unitCents !== undefined && Math.round(input.unitCents) !== found.unitCents;
    const product: Product = {
      ...found,
      ...input,
      id: found.id,
      vendorId: found.vendorId,
      addedAt: found.addedAt,
      updatedAt: now(),
      priceHistory: changed
        ? [...found.priceHistory, { at: now(), unitCents: Math.round(input.unitCents!), qty: input.moq ?? found.moq }]
        : found.priceHistory,
    };
    return { doc: { ...doc, products: doc.products.map((p) => (p.id === found.id ? product : p)) }, product };
  }

  const unitCents = Math.max(0, Math.round(num(input.unitCents)));
  const product: Product = {
    category: "other",
    moq: 1,
    reorder: null,
    ...input,
    unitCents,
    id: newId("p", doc.products),
    name: input.name.trim(),
    priceHistory: unitCents ? [{ at: now(), unitCents, qty: input.moq ?? 1 }] : [],
    addedAt: now(),
    updatedAt: now(),
  };
  return { doc: { ...doc, products: [...doc.products, product] }, product };
}

/** The owner's own verdict on something they held. */
export function rateProduct(
  doc: SourcingDoc,
  productId: string,
  r: { myRating?: number; verdict?: Verdict; reorder?: boolean | null; tested?: boolean; notes?: string },
): SourcingDoc {
  return {
    ...doc,
    products: doc.products.map((p) =>
      p.id === productId
        ? {
            ...p,
            ...r,
            myRating: r.myRating === undefined ? p.myRating : clamp(Math.round(r.myRating), 1, 10),
            tested: r.tested ?? true,
            updatedAt: now(),
          }
        : p,
    ),
  };
}

export function logSample(doc: SourcingDoc, productId: string, s: Partial<Sample> = {}): { doc: SourcingDoc; sample: Sample } {
  if (!doc.products.some((p) => p.id === productId)) throw new Error("That product is not on the desk yet.");
  const sample: Sample = {
    status: "requested",
    ...s,
    id: newId("s", doc.samples),
    productId,
    requestedAt: str(s.requestedAt, now()),
  };
  return { doc: { ...doc, samples: [...doc.samples, sample] }, sample };
}

/** Move a sample along its ladder, stamping the date of the step it reached. */
export function advanceSample(doc: SourcingDoc, sampleId: string, status: SampleStatus, extra: Partial<Sample> = {}): SourcingDoc {
  const stamp: Partial<Sample> =
    status === "paid" ? { paidAt: now() }
    : status === "shipped" ? { shippedAt: now() }
    : status === "arrived" ? { arrivedAt: now() }
    : status === "judged" ? { judgedAt: now() }
    : {};
  return {
    ...doc,
    samples: doc.samples.map((s) => (s.id === sampleId ? { ...s, ...stamp, ...extra, status } : s)),
  };
}

export function logPurchase(doc: SourcingDoc, productId: string, o: Partial<Purchase> & { qty: number }): { doc: SourcingDoc; purchase: Purchase } {
  const product = doc.products.find((p) => p.id === productId);
  if (!product) throw new Error("That product is not on the desk yet.");
  const purchase: Purchase = {
    status: "ordered",
    unitCents: product.unitCents,
    ...o,
    qty: Math.max(1, Math.round(o.qty)),
    id: newId("o", doc.purchases),
    productId,
    orderedAt: str(o.orderedAt, now()),
  };
  return { doc: { ...doc, purchases: [...doc.purchases, purchase] }, purchase };
}

/** What an order really cost, from what was actually paid - not an estimate. */
export function purchaseLanded(o: Purchase): { perPieceCents: number; totalCents: number } {
  const goods = o.unitCents * o.qty;
  const totalCents = goods + num(o.freightCents) + num(o.dutyCents) + num(o.feesCents);
  return { perPieceCents: o.qty > 0 ? Math.round(totalCents / o.qty) : 0, totalCents };
}

export function logMessage(doc: SourcingDoc, vendorId: string, dir: "out" | "in", body: string): { doc: SourcingDoc; message: Message } {
  if (!doc.vendors.some((v) => v.id === vendorId)) throw new Error("That vendor is not on the desk yet.");
  const message: Message = { id: newId("m", doc.messages), vendorId, dir, body: body.trim(), at: now() };
  return { doc: { ...doc, messages: [...doc.messages, message] }, message };
}

/** Pin or unpin a product for the side-by-side. Four at most - past that it is a table. */
export function toggleCompare(doc: SourcingDoc, productId: string): SourcingDoc {
  const on = doc.compare.includes(productId);
  const compare = on ? doc.compare.filter((id) => id !== productId) : [...doc.compare, productId].slice(-4);
  return { ...doc, compare };
}

export function removeVendor(doc: SourcingDoc, vendorId: string): SourcingDoc {
  const gone = new Set(doc.products.filter((p) => p.vendorId === vendorId).map((p) => p.id));
  return {
    ...doc,
    vendors: doc.vendors.filter((v) => v.id !== vendorId),
    products: doc.products.filter((p) => p.vendorId !== vendorId),
    samples: doc.samples.filter((s) => !gone.has(s.productId)),
    purchases: doc.purchases.filter((o) => !gone.has(o.productId)),
    messages: doc.messages.filter((m) => m.vendorId !== vendorId),
    compare: doc.compare.filter((id) => !gone.has(id)),
  };
}

export function removeProduct(doc: SourcingDoc, productId: string): SourcingDoc {
  return {
    ...doc,
    products: doc.products.filter((p) => p.id !== productId),
    samples: doc.samples.filter((s) => s.productId !== productId),
    purchases: doc.purchases.filter((o) => o.productId !== productId),
    compare: doc.compare.filter((id) => id !== productId),
  };
}

/** What the desk is worth knowing at a glance. */
export function summary(doc: SourcingDoc) {
  const rows = rank(doc, { lane: "value" });
  const tested = doc.products.filter((p) => typeof p.myRating === "number").length;
  const reorder = doc.products.filter((p) => p.reorder === true).length;
  const openSamples = doc.samples.filter((s) => s.status !== "judged" && s.status !== "cancelled").length;
  const spentCents = doc.purchases
    .filter((o) => o.status !== "cancelled")
    .reduce((t, o) => t + purchaseLanded(o).totalCents, 0);
  const trusted = doc.vendors.filter((v) => reliability(v, doc).score >= 70).length;
  return {
    vendors: doc.vendors.length,
    products: doc.products.length,
    factories: doc.vendors.filter((v) => v.maker === "factory").length,
    trusted,
    tested,
    reorder,
    openSamples,
    spentCents,
    bestValue: rows.find((r) => r.wins.includes("value")) ?? null,
    cheapest: rows.find((r) => r.wins.includes("cheapest")) ?? null,
    verdict: verdictLine(rows),
  };
}

export { EMPTY_DOC };
