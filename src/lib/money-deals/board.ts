// ---------------------------------------------------------------------------
// The owner's Deal Scout board: what they are watching and working, the
// searches that watch for them, sale dates, and their edits to the sources.
// One synced blob (app_state `money-deals:v1`), the same way Money Agent
// Studio keeps its own board, so a deal watched on the phone is on the laptop.
//
// Rules from the build checklist: no duplicates (a deal is keyed by its link or
// its address), newest first, every change undoable by the caller.
// ---------------------------------------------------------------------------

import { EMPTY_EDITS, normalizeEdits, type SourceEdits } from "./sources";

export type DealKind = "property" | "thing";

export const DEAL_STAGES = [
  { id: "watch", label: "Watching", hint: "worth a closer look" },
  { id: "contacted", label: "Contacted", hint: "called, messaged or registered to bid" },
  { id: "offer", label: "Offer in", hint: "bid placed or offer made" },
  { id: "won", label: "Bought", hint: "it is yours — now fix, rent or list it" },
  { id: "sold", label: "Sold", hint: "money back, profit logged" },
  { id: "passed", label: "Passed", hint: "lost it or walked away" },
] as const;

export type DealStage = (typeof DEAL_STAGES)[number]["id"];

export interface Deal {
  id: string;
  kind: DealKind;
  title: string;
  /** A property or deal category id from categories.ts. */
  category: string;
  url: string | null;
  address: string | null;
  zip: string | null;
  /** Asking price or current bid. */
  price: number;
  /** Estimated value (property) or sold-comp resale (thing). */
  value: number | null;
  /** Where the value came from, named on the card. */
  valueSource: string | null;
  rent: number | null;
  beds: number | null;
  baths: number | null;
  sqft: number | null;
  sourceName: string | null;
  image: string | null;
  /** Where it is, once the address was placed on the map. */
  lat?: number | null;
  lng?: number | null;
  stage: DealStage;
  /** What it really cost and really sold for, once known. */
  paid: number | null;
  soldFor: number | null;
  note: string;
  addedAt: string;
  movedAt: string;
}

export interface SavedSearch {
  id: string;
  app: "property" | "deals";
  label: string;
  zip: string | null;
  q: string;
  category: string;
  /** Row keys already seen, so only new ones are flagged. Capped. */
  seen: string[];
  newCount: number;
  checkedAt: string | null;
  createdAt: string;
}

export interface SaleDate {
  id: string;
  date: string;
  kind: string;
  title: string;
  county: string;
  state: string;
  url: string | null;
  note: string;
  /** Found by the calendar search, or typed by the owner. */
  origin: "found" | "owner";
}

export interface DealBoard {
  deals: Deal[];
  searches: SavedSearch[];
  dates: SaleDate[];
  sources: SourceEdits;
  /** The last zip searched, so the page opens where they left it. */
  lastZip: string | null;
  /** "Cash you have" on the scoreboard dial. */
  cash: number;
}

export const EMPTY_BOARD: DealBoard = { deals: [], searches: [], dates: [], sources: EMPTY_EDITS, lastZip: null, cash: 5_000 };

const arr = <T>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : []);

export function normalizeBoard(raw: unknown): DealBoard {
  const r = (raw ?? {}) as Partial<DealBoard>;
  return {
    deals: arr<Deal>(r.deals).filter((d) => d && typeof d.id === "string" && typeof d.title === "string"),
    searches: arr<SavedSearch>(r.searches).filter((s) => s && typeof s.id === "string"),
    dates: arr<SaleDate>(r.dates).filter((d) => d && typeof d.id === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d.date)),
    sources: normalizeEdits(r.sources),
    lastZip: typeof r.lastZip === "string" ? r.lastZip : null,
    cash: typeof r.cash === "number" && r.cash >= 0 ? r.cash : 5_000,
  };
}

export function newId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

/** The identity of a deal: its link without tracking bits, else its address + zip. */
export function dealKey(d: Pick<Deal, "url" | "address" | "zip" | "title">): string {
  if (d.url) return d.url.replace(/[#?].*$/, "").replace(/\/$/, "").toLowerCase();
  return `${(d.address ?? d.title).toLowerCase().replace(/\s+/g, " ").trim()}|${d.zip ?? ""}`;
}

/** Add a deal to the top; one already on the board is moved up, never doubled. */
export function addDeal(b: DealBoard, d: Deal): { board: DealBoard; existed: boolean } {
  const key = dealKey(d);
  const old = b.deals.find((x) => dealKey(x) === key);
  if (old) return { board: { ...b, deals: [old, ...b.deals.filter((x) => x !== old)] }, existed: true };
  return { board: { ...b, deals: [d, ...b.deals] }, existed: false };
}

export function moveDeal(b: DealBoard, id: string, stage: DealStage, now = new Date().toISOString()): DealBoard {
  return { ...b, deals: b.deals.map((d) => (d.id === id ? { ...d, stage, movedAt: now } : d)) };
}

export function updateDeal(b: DealBoard, id: string, patch: Partial<Deal>): DealBoard {
  return { ...b, deals: b.deals.map((d) => (d.id === id ? { ...d, ...patch, id } : d)) };
}

export function removeDeal(b: DealBoard, id: string): DealBoard {
  return { ...b, deals: b.deals.filter((d) => d.id !== id) };
}

/** Real profit on a deal that sold; null until both numbers are in. */
export function realProfit(d: Deal): number | null {
  if (d.paid == null || d.soldFor == null) return null;
  return d.soldFor - d.paid;
}

export interface BoardTotals {
  watching: number;
  working: number;
  /** Money in deals bought but not sold. */
  tiedUp: number;
  realProfit: number;
  soldCount: number;
  /** What the deals on the board say they could make, from price vs value. */
  paperSpread: number;
}

export function totals(b: DealBoard): BoardTotals {
  let tiedUp = 0;
  let profit = 0;
  let sold = 0;
  let paper = 0;
  for (const d of b.deals) {
    if (d.stage === "won") tiedUp += d.paid ?? d.price;
    if (d.stage === "sold") {
      const p = realProfit(d);
      if (p != null) profit += p;
      sold++;
    }
    if (["watch", "contacted", "offer"].includes(d.stage) && d.value && d.value > d.price) paper += d.value - d.price;
  }
  return {
    watching: b.deals.filter((d) => d.stage === "watch").length,
    working: b.deals.filter((d) => d.stage === "contacted" || d.stage === "offer").length,
    tiedUp,
    realProfit: profit,
    soldCount: sold,
    paperSpread: paper,
  };
}

// --- Saved searches ---------------------------------------------------------

export function saveSearch(b: DealBoard, s: Omit<SavedSearch, "id" | "seen" | "newCount" | "checkedAt" | "createdAt">, now = new Date().toISOString()): { board: DealBoard; existed: boolean } {
  const same = b.searches.find((x) => x.app === s.app && x.zip === s.zip && x.q.trim().toLowerCase() === s.q.trim().toLowerCase() && x.category === s.category);
  if (same) return { board: b, existed: true };
  const full: SavedSearch = { ...s, id: newId("ss"), seen: [], newCount: 0, checkedAt: null, createdAt: now };
  return { board: { ...b, searches: [full, ...b.searches] }, existed: false };
}

const SEEN_CAP = 400;

/**
 * A saved search came back with these row keys: count the ones never seen
 * before. The first check only learns what is there — nothing is "new" on day one.
 */
export function recordCheck(s: SavedSearch, keys: string[], now = new Date().toISOString()): SavedSearch {
  const seen = new Set(s.seen);
  const fresh = keys.filter((k) => !seen.has(k));
  const first = s.checkedAt == null;
  return {
    ...s,
    seen: [...fresh, ...s.seen].slice(0, SEEN_CAP),
    newCount: first ? 0 : s.newCount + fresh.length,
    checkedAt: now,
  };
}

/** The owner opened a search's results: its new count clears. */
export function markSeen(b: DealBoard, id: string): DealBoard {
  return { ...b, searches: b.searches.map((s) => (s.id === id ? { ...s, newCount: 0 } : s)) };
}

// --- Sale dates --------------------------------------------------------------

/** Add dates, skipping ones already on the calendar (same day, same link or title). Soonest first. */
export function addDates(b: DealBoard, dates: SaleDate[]): DealBoard {
  const key = (d: SaleDate) => `${d.date}|${(d.url ?? d.title).toLowerCase()}`;
  const have = new Set(b.dates.map(key));
  const merged = [...b.dates, ...dates.filter((d) => !have.has(key(d)) && have.add(key(d)))];
  return { ...b, dates: merged.sort((x, y) => x.date.localeCompare(y.date)) };
}

export function upcoming(b: DealBoard, today = new Date().toISOString().slice(0, 10)): SaleDate[] {
  return b.dates.filter((d) => d.date >= today);
}
