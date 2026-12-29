// ---------------------------------------------------------------------------
// Paste-a-listing: any link or listing text → the facts the deal math needs.
//
// The AI reads the page and answers in a fixed shape (normalizeListing keeps
// only what it understood). With no AI, or when it fails, guessListing reads
// the text by pattern — fewer facts, never invented ones, and the page says
// which reader ran.
// ---------------------------------------------------------------------------

import { DEAL_CATEGORIES, PROPERTY_CATEGORIES } from "./categories";
import { firstPrice } from "./sweep";

export interface Listing {
  kind: "property" | "thing";
  title: string;
  category: string;
  price: number | null;
  /** Estimated value (property) or what the same thing sells for (thing). */
  value: number | null;
  valueSource: string | null;
  rent: number | null;
  beds: number | null;
  baths: number | null;
  sqft: number | null;
  address: string | null;
  zip: string | null;
  year: number | null;
  /** Things worth checking before buying, in plain words. */
  flags: string[];
  reader: "ai" | "pattern";
}

const num = (v: unknown): number | null => {
  const n = typeof v === "string" ? Number(v.replace(/[$,\s]/g, "")) : Number(v);
  return Number.isFinite(n) && n > 0 ? n : null;
};

const CATEGORY_IDS = new Set<string>([...PROPERTY_CATEGORIES.map((c) => c.id), ...DEAL_CATEGORIES.map((c) => c.id)]);

export function normalizeListing(raw: unknown): Listing | null {
  const r = (raw ?? {}) as Record<string, unknown>;
  const title = typeof r.title === "string" ? r.title.trim().slice(0, 160) : "";
  if (!title) return null;
  const kind = r.kind === "thing" ? "thing" : "property";
  const cat = typeof r.category === "string" && CATEGORY_IDS.has(r.category) ? r.category : kind === "thing" ? "marketplace" : "motivated-seller";
  const zip = typeof r.zip === "string" && /^\d{5}$/.test(r.zip.trim()) ? r.zip.trim() : null;
  const year = num(r.year);
  return {
    kind,
    title,
    category: cat,
    price: num(r.price),
    value: num(r.value),
    valueSource: typeof r.valueSource === "string" && r.valueSource.trim() ? r.valueSource.trim().slice(0, 60) : null,
    rent: num(r.rent),
    beds: num(r.beds),
    baths: num(r.baths),
    sqft: num(r.sqft),
    address: typeof r.address === "string" && r.address.trim() ? r.address.trim().slice(0, 160) : null,
    zip,
    year: year && year > 1800 && year < 2100 ? Math.round(year) : null,
    flags: Array.isArray(r.flags) ? r.flags.filter((f): f is string => typeof f === "string" && f.trim().length > 3).map((f) => f.trim().slice(0, 200)).slice(0, 8) : [],
    reader: "ai",
  };
}

/** Words that mark a listing as a house, and words that mark the kind of sale. */
const HOUSE = /\b(bed|bd|bath|ba|sq\.?\s?ft|sqft|home|house|duplex|condo|lot|parcel|acre|property)\b/i;
const KIND_WORDS: [RegExp, string][] = [
  [/tax deed/i, "tax-deed"],
  [/tax lien|lien certificate/i, "tax-lien"],
  [/land bank/i, "land-bank"],
  [/sheriff/i, "sheriff-sale"],
  [/pre-?foreclosure|lis pendens|notice of default/i, "pre-foreclosure"],
  [/probate|estate of|executor/i, "probate"],
  [/\breo\b|bank[- ]owned|bank seized/i, "bank-owned"],
  [/\bhud\b|homepath|homesteps|gsa/i, "gov-owned"],
  [/fixer|as-is|investor special|tlc|handyman/i, "fix-and-flip"],
  [/\bfree\b|curb alert/i, "free"],
  [/trailer|tractor|truck|excavator|skid steer|loader|forklift/i, "equipment"],
];

/** The no-AI reader: only what the text plainly says. */
export function guessListing(text: string): Listing {
  const t = text.replace(/\s+/g, " ").trim();
  const house = HOUSE.test(t);
  const pick = (re: RegExp) => {
    const m = t.match(re);
    return m ? num(m[1]) : null;
  };
  const cat = KIND_WORDS.find(([re]) => re.test(t))?.[1] ?? (house ? "motivated-seller" : "marketplace");
  const zip = t.match(/\b([0-9]{5})(?:-\d{4})?\b(?![\d,])/)?.[1] ?? null;
  const flags: string[] = [];
  if (/as-is|as is/i.test(t)) flags.push("Sold as-is — price the repairs before you offer.");
  if (/cash only/i.test(t)) flags.push("Cash only — no loan.");
  if (/occupied|tenant/i.test(t)) flags.push("Occupied — you may need an eviction or a lease takeover.");
  if (/wire|gift card|zelle|western union/i.test(t) && !house) flags.push("Payment by wire or gift card is a common scam sign.");
  return {
    kind: house ? "property" : "thing",
    title: t.slice(0, 90) || "Pasted listing",
    category: cat,
    price: firstPrice(t),
    value: pick(/(?:zestimate|estimated value|est\.? value|arv|appraised|market value|worth)[^$\d]{0,20}\$?([\d,]{4,})/i),
    valueSource: null,
    rent: pick(/(?:rent(?:s|al)?(?: estimate)?|rents? for)[^$\d]{0,15}\$?([\d,]{3,5})/i),
    beds: pick(/(\d{1,2})\s?(?:bd|bed|beds|bedrooms?)\b/i),
    baths: pick(/(\d(?:\.\d)?)\s?(?:ba|bath|baths|bathrooms?)\b/i),
    sqft: pick(/([\d,]{3,6})\s?(?:sq\.?\s?ft|sqft|square feet)/i),
    address: t.match(/\b\d{2,6}\s+[A-Z][A-Za-z0-9.\s]{2,40}?\s(?:St|Street|Ave|Avenue|Rd|Road|Dr|Drive|Blvd|Ln|Lane|Ct|Way|Pl)\b\.?/)?.[0] ?? null,
    zip,
    year: (() => {
      const y = t.match(/\b(19[5-9]\d|20[0-4]\d)\b/);
      return y && !house ? Number(y[1]) : null;
    })(),
    flags,
    reader: "pattern",
  };
}

export const LISTING_PROMPT = `You read one real-estate listing or one item-for-sale listing and answer ONLY with JSON:
{"kind":"property"|"thing","title":string,"category":one of [${[...CATEGORY_IDS].join(", ")}],"price":number|null,"value":number|null,"valueSource":string|null,"rent":number|null,"beds":number|null,"baths":number|null,"sqft":number|null,"address":string|null,"zip":"5 digits"|null,"year":number|null,"flags":[string]}
Rules: copy numbers the page states; never estimate a number the page does not give (use null). "value" is a stated estimate (Zestimate, Redfin Estimate, assessed, appraised, ARV) — name it in valueSource. For a thing, "value" is a stated retail/book value only. "flags" are concrete risks a buyer must check, from the page's own words (as-is, occupied, liens, redemption period, salvage title, cash only, buyer's premium, no inspection, payment by wire/gift card). Pick the category from the sale type (tax deed, sheriff sale, REO, probate...) or the thing's kind.`;
