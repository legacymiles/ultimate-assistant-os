// ---------------------------------------------------------------------------
// One lot shape for the flip finder's three live feeds — GSA surplus lots,
// Slickdeals/DealNews clearance and the sweep across the deals sources — so the
// spread field, the ledger and the read-out never care where a lot came from.
// Pure: no fetching, nothing invented. A price the feed did not give is null.
// ---------------------------------------------------------------------------

import { dealCategoryById } from "./categories";
import type { SurplusLot } from "./feeds";
import { itemFlip, type ItemFlipResult } from "./math";
import type { Resale } from "./resale";
import type { Source } from "./sources";
import { firstPrice, type SweepRow } from "./sweep";

export type LotFeed = "surplus" | "clearance" | "sweep";

export interface ScanLot {
  /** Stable per link — the session's estimate cache and the selection use it. */
  key: string;
  feed: LotFeed;
  /** Short reference shown in the ledger: "GSA 11QSCI27080042", "Slickdeals". */
  ref: string;
  title: string;
  /** A deal category id (categories.ts DEAL_CATEGORIES). */
  category: string;
  /** Current high bid, asking price, or 0 when it is given away; null = not stated. */
  price: number | null;
  bidders: number | null;
  where: string;
  state: string | null;
  zip: string | null;
  /** When bidding closes (surplus), when it was posted (clearance), a date mentioned (sweep). */
  ends: string | null;
  endsLabel: "ends" | "posted" | "date";
  url: string;
  image: string | null;
  sourceName: string;
  snippet: string | null;
  agency: string | null;
}

export function lotKey(url: string): string {
  return url.replace(/[#?].*$/, "").replace(/\/$/, "").toLowerCase();
}

const titleCase = (s: string) => s.toLowerCase().replace(/\b([a-z])/g, (m) => m.toUpperCase());

export function fromSurplus(l: SurplusLot): ScanLot {
  return {
    key: lotKey(l.url),
    feed: "surplus",
    ref: l.id.replace(/^gsa-/, "GSA ").replace(/-/g, " ").slice(0, 28),
    title: /[a-z]/.test(l.title) ? l.title : titleCase(l.title),
    category: "gov-surplus",
    // A lot nobody has bid on yet has no price — "0" is not "free".
    price: l.bid > 0 ? l.bid : null,
    bidders: l.bidders,
    where: [l.city ? titleCase(l.city) : "", l.state].filter(Boolean).join(", "),
    state: l.state || null,
    zip: l.zip || null,
    ends: l.ends || null,
    endsLabel: "ends",
    url: l.url,
    image: l.image,
    sourceName: "GSA Auctions",
    snippet: null,
    agency: l.agency || null,
  };
}

export interface ClearanceItem {
  title: string;
  url: string;
  source: string;
  publishedAt: string;
}

export function fromClearance(i: ClearanceItem): ScanLot {
  return {
    key: lotKey(i.url),
    feed: "clearance",
    ref: i.source,
    title: i.title,
    category: "clearance",
    price: firstPrice(i.title),
    bidders: null,
    where: "Online",
    state: null,
    zip: null,
    ends: i.publishedAt || null,
    endsLabel: "posted",
    url: i.url,
    image: null,
    sourceName: i.source,
    snippet: null,
    agency: null,
  };
}

/** A sweep row → a lot. Its category is its source's, else the band it was searched under. */
export function fromSweep(r: SweepRow, searchedCategory: string, sources: Source[]): ScanLot {
  const src = r.sourceId ? sources.find((s) => s.id === r.sourceId) : undefined;
  const category = src && dealCategoryById(src.category) ? src.category : dealCategoryById(searchedCategory) ? searchedCategory : "marketplace";
  const free = category === "free" || /\bfree\b|curb alert/i.test(r.title);
  return {
    key: lotKey(r.url),
    feed: "sweep",
    ref: r.sourceName,
    title: r.title,
    category,
    price: r.price ?? (free ? 0 : null),
    bidders: null,
    where: r.host,
    state: null,
    zip: null,
    ends: r.dates[0] ?? null,
    endsLabel: "date",
    url: r.url,
    image: null,
    sourceName: r.sourceName,
    snippet: r.snippet || null,
    agency: null,
  };
}

/** Merge feeds, first one wins on the same link. */
export function mergeLots(...lists: ScanLot[][]): ScanLot[] {
  const seen = new Set<string>();
  const out: ScanLot[] = [];
  for (const list of lists) {
    for (const l of list) {
      if (seen.has(l.key)) continue;
      seen.add(l.key);
      out.push(l);
    }
  }
  return out;
}

/** The flip numbers for a lot once a resale is known: local cash sale, nothing else assumed. */
export function lotFlip(lot: Pick<ScanLot, "price">, resale: number | null): ItemFlipResult | null {
  if (!(resale && resale > 0) || lot.price == null) return null;
  return itemFlip({ ask: lot.price, resale });
}

/** What the sweep searches for when nothing is typed: the kind's own plain words. */
export const SWEEP_WORDS: Record<string, string> = {
  free: "free",
  "gov-surplus": "surplus auction",
  equipment: "trailer",
  vehicles: "auction car",
  liquidation: "pallet",
  estate: "estate sale",
  storage: "storage auction",
  marketplace: "",
  clearance: "clearance",
};

/** Kinds found near a person, where adding the city makes the search local. */
export const LOCAL_KINDS = new Set(["free", "marketplace", "estate", "storage", "vehicles", "equipment"]);

/** The words the sweep sends, or null when there is nothing to search for yet. */
export function sweepTerms(typed: string, category: string, city: string | null): string | null {
  const words = typed.trim() || SWEEP_WORDS[category] || "";
  if (!words) return null;
  const local = city && (category === "all" || LOCAL_KINDS.has(category)) && !words.toLowerCase().includes(city.toLowerCase());
  return local ? `${words} ${city}` : words;
}

const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "Dec 28", "Today", "3 h ago" — the ledger's Ends column. "—" when the feed gave no date. */
export function whenText(lot: Pick<ScanLot, "ends" | "endsLabel">, now = new Date()): string {
  if (!lot.ends) return "—";
  const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(lot.ends);
  const t = dateOnly ? new Date(`${lot.ends}T12:00:00`) : new Date(lot.ends);
  if (Number.isNaN(t.getTime())) return "—";
  if (lot.endsLabel === "posted") {
    const h = Math.max(0, Math.round((now.getTime() - t.getTime()) / 3_600_000));
    return h < 1 ? "just now" : h < 48 ? `${h} h ago` : `${Math.round(h / 24)} d ago`;
  }
  const sameDay = t.getFullYear() === now.getFullYear() && t.getMonth() === now.getMonth() && t.getDate() === now.getDate();
  return sameDay ? "Today" : `${MON[t.getMonth()]} ${t.getDate()}`;
}

/** The resale a lot should be judged on: the typed one, else the AI estimate's typical. */
export function resaleOf(read: { typed?: number | null; resale?: Resale | null } | undefined): number | null {
  if (!read) return null;
  if (read.typed && read.typed > 0) return read.typed;
  return read.resale?.typical ?? null;
}
