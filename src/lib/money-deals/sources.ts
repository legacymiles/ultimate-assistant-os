// ---------------------------------------------------------------------------
// Where both apps look — one registry the owner can grow.
//
// The owner's ask (2026-12-27): "have a page that shows all the places u are
// looking for both of these so i can always add more or better sites." So the
// list is data, not code: a researched seed (sourcesSeed.ts) plus the owner's
// own edits, merged here. A seed entry the owner edits keeps its id, so a
// later seed update never wipes the edit; one the owner removes stays hidden.
//
// A source with a `searchUrl` opens already searched: {zip}, {q}, {city},
// {state} (two letters), {stateName} and {county} are filled from what the
// person typed. A placeholder with nothing to fill means the plain `url` opens
// instead — never a link with a literal "{zip}" in it.
// ---------------------------------------------------------------------------

export type SourceApp = "property" | "deals";

export interface Source {
  id: string;
  app: SourceApp;
  name: string;
  /** The site's front door. */
  url: string;
  /** A category id from categories.ts (property or deal side). */
  category: string;
  /** How far it reaches. */
  scope: "national" | "state" | "county" | "city" | "zip";
  /** The reach in plain words, e.g. "by county (Florida)". */
  reach?: string;
  /** What came back when the address was last fetched. */
  checked?: string;
  /** A search link with placeholders, when the site really takes one. */
  searchUrl?: string | null;
  needsAccount: boolean;
  /** A JSON / RSS / ArcGIS endpoint, when there is one. */
  api?: string | null;
  /** One line: why it has deals. */
  why: string;
  unverified?: boolean;
  /** Owner's controls. */
  paused?: boolean;
  /** 1-5 stars, the owner's own rating. */
  rating?: number;
  note?: string;
  origin: "seed" | "owner";
}

/**
 * Source kinds beyond the deal categories in categories.ts: places that are
 * not a kind of deal but help price or find one.
 */
export const EXTRA_KINDS: Record<string, string> = {
  auction: "Auction sites",
  comps: "Sold comps (what it is worth)",
  "rent-data": "Rent data",
  data: "Free data & maps",
  "sold-price": "Sold prices (what it is worth)",
};

export interface SourceEdits {
  /** Owner-added sources. */
  added: Source[];
  /** Changes to seed sources, by id. */
  changed: Record<string, Partial<Source>>;
  /** Seed ids the owner removed. */
  removed: string[];
}

export const EMPTY_EDITS: SourceEdits = { added: [], changed: {}, removed: [] };

export function normalizeEdits(raw: unknown): SourceEdits {
  const r = (raw ?? {}) as Partial<SourceEdits>;
  return {
    added: Array.isArray(r.added) ? r.added.filter((s) => s && typeof s.id === "string" && typeof s.url === "string") : [],
    changed: r.changed && typeof r.changed === "object" ? r.changed : {},
    removed: Array.isArray(r.removed) ? r.removed.filter((x) => typeof x === "string") : [],
  };
}

/** The live list: seed minus removed, with edits laid over, then the owner's own. */
export function mergeSources(seed: Source[], edits: SourceEdits): Source[] {
  const gone = new Set(edits.removed);
  const out: Source[] = [];
  for (const s of seed) {
    if (gone.has(s.id)) continue;
    const change = edits.changed[s.id];
    out.push(change ? { ...s, ...change, id: s.id, origin: "seed" } : s);
  }
  const ids = new Set(out.map((s) => s.id));
  for (const s of edits.added) {
    if (gone.has(s.id) || ids.has(s.id)) continue;
    out.push({ ...s, origin: "owner" });
    ids.add(s.id);
  }
  return out;
}

/** Fold one owner change into the edits; an owner source is edited in place. */
export function editSource(edits: SourceEdits, id: string, patch: Partial<Source>): SourceEdits {
  if (edits.added.some((s) => s.id === id)) {
    return { ...edits, added: edits.added.map((s) => (s.id === id ? { ...s, ...patch, id } : s)) };
  }
  return { ...edits, changed: { ...edits.changed, [id]: { ...edits.changed[id], ...patch } } };
}

export function removeSource(edits: SourceEdits, id: string): SourceEdits {
  if (edits.added.some((s) => s.id === id)) return { ...edits, added: edits.added.filter((s) => s.id !== id) };
  return edits.removed.includes(id) ? edits : { ...edits, removed: [...edits.removed, id] };
}

export function restoreSource(edits: SourceEdits, id: string): SourceEdits {
  const changed = { ...edits.changed };
  delete changed[id];
  return { ...edits, removed: edits.removed.filter((x) => x !== id), changed };
}

/** Problems with a source the owner typed, in plain words; empty = fine. */
export function checkSource(s: Partial<Source>, existing: Source[]): string[] {
  const out: string[] = [];
  if (!s.name || !s.name.trim()) out.push("Give it a name.");
  const url = (s.url ?? "").trim();
  if (!/^https?:\/\/[^\s/]+\.[^\s]+/i.test(url)) out.push("The address must start with http:// or https://.");
  if (s.searchUrl && !/^https?:\/\//i.test(s.searchUrl)) out.push("The search link must start with http:// or https://.");
  if (s.searchUrl && !/\{(zip|q|city|state|stateName|county)\}/.test(s.searchUrl)) {
    out.push("A search link needs at least one of {zip}, {q}, {city}, {state} or {county} where the search goes.");
  }
  const host = hostOf(url);
  if (host && existing.some((e) => e.id !== s.id && hostOf(e.url) === host && e.app === s.app && e.name.trim().toLowerCase() === (s.name ?? "").trim().toLowerCase())) {
    out.push("That site is already on the list.");
  }
  return out;
}

export function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "").toLowerCase();
  } catch {
    return "";
  }
}

export function newSourceId(name: string): string {
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 32) || "site";
  return `own-${slug}-${Math.random().toString(36).slice(2, 7)}`;
}

// ---------------------------------------------------------------------------
// Filling a search link.
// ---------------------------------------------------------------------------

export interface Place {
  zip?: string;
  city?: string;
  /** Two-letter state code. */
  state?: string;
  stateName?: string;
  county?: string;
}

export interface SearchTerms extends Place {
  q?: string;
}

const PLACEHOLDER = /\{(zip|q|city|state|stateName|county)\}/g;

/** A placeholder in the host (Craigslist's {city}.craigslist.org) wants a lower-case, joined word. */
function slugValue(value: string, template: string, at: number): string {
  const scheme = template.indexOf("//");
  const hostEnd = template.indexOf("/", scheme + 2);
  const inHost = scheme >= 0 && at > scheme && (hostEnd < 0 || at < hostEnd);
  return inHost ? value.toLowerCase().replace(/[^a-z0-9]/g, "") : encodeURIComponent(value);
}

/** The search link with everything filled, or null when a needed value is missing. */
export function fillSearchUrl(template: string, terms: SearchTerms): string | null {
  let missing = false;
  const filled = template.replace(PLACEHOLDER, (_m, key: keyof SearchTerms, at: number) => {
    const raw = (terms[key] ?? "").toString().trim();
    if (!raw) {
      missing = true;
      return "";
    }
    return slugValue(raw, template, at);
  });
  return missing ? null : filled;
}

/** Where a source should open for these terms: the filled search, else its front door. */
export function openUrl(s: Source, terms: SearchTerms): { href: string; searched: boolean } {
  if (s.searchUrl) {
    const filled = fillSearchUrl(s.searchUrl, terms);
    if (filled) return { href: filled, searched: true };
  }
  return { href: s.url, searched: false };
}

/** A US zip: five digits, optionally +4. */
export function cleanZip(input: string): string | null {
  const m = input.trim().match(/^(\d{5})(?:-\d{4})?$/);
  return m ? m[1] : null;
}
