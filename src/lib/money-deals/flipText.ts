// ---------------------------------------------------------------------------
// The analyzer's reading glass, pure: given the pasted words and the facts the
// reader returned, find WHERE in the words each fact is stated, so the screen
// can bracket it and number it to match its slot. A fact the words do not
// contain is simply not marked — the slot still shows it, nothing is faked.
// ---------------------------------------------------------------------------

import type { Listing } from "./analyze";

/** The numbered slots on the right of the analyzer, in order (01-07). */
export const SLOTS = ["Sale type", "Price", "Stated value", "Year", "Rent", "Size", "Address"] as const;

export interface Mark {
  start: number;
  end: number;
  /** "01"…"07" for a fact slot, "F1"… for a flag. */
  label: string;
  flag: boolean;
}

export interface TextPiece {
  text: string;
  mark: Mark | null;
}

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** A whole-dollar number as it may be written: 86500, 86,500, $86,500, $86.5k. */
export function moneyPattern(n: number): RegExp {
  const whole = Math.round(n);
  const digits = String(whole);
  const commas = digits.replace(/\B(?=(\d{3})+(?!\d))/g, ",?");
  const k = whole >= 1000 && whole % 100 === 0 ? `|\\$?\\s?${esc(String(whole / 1000))}\\s?[kK]\\b` : "";
  return new RegExp(`(?:\\$\\s?)?(?<![\\d,.])${commas}(?:\\.\\d{1,2})?(?![\\d,])${k}`);
}

/** Sale-type words, the same families analyze.ts reads. */
const KIND_WORDS: Record<string, RegExp> = {
  "tax-deed": /tax deed/i,
  "tax-lien": /tax lien|lien certificate/i,
  "land-bank": /land bank/i,
  "sheriff-sale": /sheriff(?:'s)? sale|sheriff/i,
  "pre-foreclosure": /pre-?foreclosure|lis pendens|notice of default/i,
  probate: /probate|estate of|executor/i,
  "bank-owned": /\breo\b|bank[- ]owned|bank seized/i,
  "gov-owned": /\bhud\b|homepath|homesteps|\bgsa\b/i,
  "fix-and-flip": /fixer|investor special|\btlc\b|handyman/i,
  "motivated-seller": /motivated|must sell|investor special|price reduced|bring (?:all )?offers/i,
  free: /\bfree\b|curb alert/i,
  equipment: /trailer|tractor|truck|excavator|skid steer|loader|forklift/i,
  "gov-surplus": /surplus|\bgsa\b|govdeals/i,
  vehicles: /\b(?:car|sedan|suv|pickup|salvage)\b/i,
  liquidation: /pallet|liquidation|returns/i,
  estate: /estate sale/i,
  storage: /storage unit|storage auction/i,
  clearance: /clearance|price error/i,
};

/** Warning words, and how to tell which of the reader's flags each belongs to. */
const FLAG_WORDS: { re: RegExp; about: RegExp }[] = [
  { re: /as-is|\bas is\b/i, about: /as-is|as is/i },
  { re: /cash only/i, about: /cash/i },
  { re: /occupied|tenant/i, about: /occupied|tenant|eviction|lease/i },
  { re: /\bwire\b|gift card|zelle|western union|cash ?app|venmo/i, about: /wire|gift card|zelle|scam|payment/i },
  { re: /salvage title|rebuilt title|no title/i, about: /title/i },
  { re: /buyer'?s premium/i, about: /premium/i },
  { re: /no inspection|no inspections|sight unseen/i, about: /inspect|unseen/i },
  { re: /redemption period/i, about: /redemption/i },
  { re: /\bliens?\b/i, about: /lien/i },
  { re: /shipping only|out of state/i, about: /ship|out of state|scam/i },
];

export function findMarks(text: string, l: Listing): Mark[] {
  const found: Mark[] = [];
  const add = (re: RegExp | null, label: string, flag = false) => {
    if (!re) return;
    const m = re.exec(text);
    if (m && m[0].trim()) found.push({ start: m.index, end: m.index + m[0].length, label, flag });
  };
  add(KIND_WORDS[l.category] ?? null, "01");
  if (l.price) add(moneyPattern(l.price), "02");
  if (l.value) add(moneyPattern(l.value), "03");
  if (l.year) add(new RegExp(`\\b${l.year}\\b`), "04");
  if (l.rent) add(moneyPattern(l.rent), "05");
  if (l.beds) add(new RegExp(`\\b${l.beds}\\s?(?:bd|bed|beds|bedrooms?)\\b`, "i"), "06");
  if (l.sqft) add(new RegExp(`${moneyPattern(l.sqft).source}\\s?(?:sq\\.?\\s?ft|sqft|square feet)`, "i"), "06");
  if (l.address) add(new RegExp(esc(l.address), "i"), "07");
  else if (l.zip) add(new RegExp(`\\b${l.zip}\\b`), "07");
  for (const f of FLAG_WORDS) {
    const i = l.flags.findIndex((x) => f.about.test(x));
    if (i >= 0) add(f.re, `F${i + 1}`, true);
  }
  // Earliest first; a mark overlapping an earlier one is dropped.
  found.sort((a, b) => a.start - b.start || b.end - a.end);
  const out: Mark[] = [];
  for (const m of found) if (!out.length || m.start >= out[out.length - 1].end) out.push(m);
  return out;
}

/** The words cut into plain and marked pieces, in order. */
export function markText(text: string, l: Listing): TextPiece[] {
  const marks = findMarks(text, l);
  const out: TextPiece[] = [];
  let at = 0;
  for (const m of marks) {
    if (m.start > at) out.push({ text: text.slice(at, m.start), mark: null });
    out.push({ text: text.slice(m.start, m.end), mark: m });
    at = m.end;
  }
  if (at < text.length) out.push({ text: text.slice(at), mark: null });
  return out;
}

/** A pasted box → the link to read (if it starts with one) and the words to read with it. */
export function splitPaste(raw: string): { url: string | null; text: string } {
  const t = raw.trim();
  const m = t.match(/^(https?:\/\/\S+)/i);
  if (!m) return { url: null, text: t };
  return { url: m[1], text: t.slice(m[1].length).trim() };
}
