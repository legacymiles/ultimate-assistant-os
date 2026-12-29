// ---------------------------------------------------------------------------
// The Sources screen's pure half: kind names and their order, the filter, the
// true totals (always counted from the list, never typed), and the search-link
// preview that shows each placeholder filled from the current place.
// ---------------------------------------------------------------------------

import { DEAL_CATEGORIES, PROPERTY_CATEGORIES } from "./categories";
import {
  EXTRA_KINDS,
  openUrl,
  type SearchTerms,
  type Source,
  type SourceApp,
} from "./sources";

/** Kinds in the order the spectrum and the dropdown show them, per app. */
export const KIND_ORDER: Record<SourceApp, string[]> = {
  property: [
    "tax-lien",
    "tax-deed",
    "sheriff-sale",
    "land-bank",
    "pre-foreclosure",
    "probate",
    "bank-owned",
    "gov-owned",
    "auction",
    "motivated-seller",
    "cashflowing",
    "fix-and-flip",
    "comps",
    "rent-data",
    "data",
  ],
  deals: [
    ...DEAL_CATEGORIES.map((c) => c.id as string),
    "auction",
    "sold-price",
  ],
};

/** Every kind a source may be filed under, for the add form: categories.ts ids plus EXTRA_KINDS. */
export function kindsFor(app: SourceApp): string[] {
  const base =
    app === "property"
      ? PROPERTY_CATEGORIES.map((c) => c.id as string)
      : DEAL_CATEGORIES.map((c) => c.id as string);
  const extra =
    app === "property"
      ? ["auction", "comps", "rent-data", "data"]
      : ["auction", "sold-price"];
  const all = [...new Set([...base, ...extra])];
  return all.sort((a, b) => orderOf(app, a) - orderOf(app, b));
}

function orderOf(app: SourceApp, kind: string): number {
  const i = KIND_ORDER[app].indexOf(kind);
  return i < 0 ? 999 : i;
}

export function kindLabel(kind: string): string {
  return (
    PROPERTY_CATEGORIES.find((c) => c.id === kind)?.label ??
    DEAL_CATEGORIES.find((c) => c.id === kind)?.label ??
    EXTRA_KINDS[kind] ??
    kind.replace(/-/g, " ").replace(/^./, (c) => c.toUpperCase())
  );
}

/** A short name for a kind's range on the spectrum. */
export function kindShort(kind: string): string {
  const SHORT: Record<string, string> = {
    "tax-lien": "Lien",
    "tax-deed": "Deed",
    "sheriff-sale": "Sheriff",
    "land-bank": "Land bank",
    "pre-foreclosure": "Pre-fcl",
    probate: "Prob.",
    "bank-owned": "REO",
    "gov-owned": "Gov",
    auction: "Auctions",
    "motivated-seller": "Motivated",
    comps: "Comps",
    "rent-data": "Rent",
    data: "Data",
    free: "Free",
    "gov-surplus": "Surplus",
    equipment: "Equipment",
    vehicles: "Cars",
    liquidation: "Liq.",
    estate: "Estate",
    storage: "Stor.",
    marketplace: "Market",
    clearance: "Clearance",
    "sold-price": "Sold $",
  };
  return SHORT[kind] ?? kindLabel(kind).slice(0, 8);
}

/** Stable display order: Property then Deals, by kind, the owner's own first inside a kind. */
export function sortSources(list: Source[]): Source[] {
  return list
    .map((s, i) => ({ s, i }))
    .sort(
      (a, b) =>
        (a.s.app === b.s.app ? 0 : a.s.app === "property" ? -1 : 1) ||
        orderOf(a.s.app, a.s.category) - orderOf(b.s.app, b.s.category) ||
        a.s.category.localeCompare(b.s.category) ||
        (a.s.origin === b.s.origin ? 0 : a.s.origin === "owner" ? -1 : 1) ||
        a.i - b.i,
    )
    .map((x) => x.s);
}

export interface SourceFilter {
  app: "all" | SourceApp;
  kind: string;
  onlySearch: boolean;
  account: "any" | "none" | "needs";
  status: "all" | "active" | "paused";
  origin: "all" | "seed" | "owner";
  find: string;
  /** Hide sites that only cover another state (needs the place's state). */
  myState: boolean;
}

export const ALL_SOURCES: SourceFilter = {
  app: "all",
  kind: "all",
  onlySearch: false,
  account: "any",
  status: "all",
  origin: "all",
  find: "",
  myState: false,
};

export function isDefaultFilter(f: SourceFilter): boolean {
  return (Object.keys(ALL_SOURCES) as (keyof SourceFilter)[]).every((k) =>
    k === "find" ? !f.find.trim() : f[k] === ALL_SOURCES[k],
  );
}

export function matchSource(
  s: Source,
  f: SourceFilter,
  stateName?: string,
): boolean {
  if (f.myState && otherState(s, stateName)) return false;
  if (f.app !== "all" && s.app !== f.app) return false;
  if (f.kind !== "all" && s.category !== f.kind) return false;
  if (f.onlySearch && !s.searchUrl) return false;
  if (f.account === "none" && s.needsAccount) return false;
  if (f.account === "needs" && !s.needsAccount) return false;
  if (f.status === "active" && s.paused) return false;
  if (f.status === "paused" && !s.paused) return false;
  if (f.origin !== "all" && s.origin !== f.origin) return false;
  const q = f.find.trim().toLowerCase();
  if (q) {
    const hay =
      `${s.name} ${s.url} ${s.why} ${kindLabel(s.category)} ${s.reach ?? ""} ${s.note ?? ""}`.toLowerCase();
    if (!q.split(/\s+/).every((w) => hay.includes(w))) return false;
  }
  return true;
}

export interface SourceTotals {
  total: number;
  property: number;
  deals: number;
  /** Has a search link at all. */
  byPlace: number;
  /** Opens already searched for these terms right now. */
  searchedNow: number;
  needsAccount: number;
  paused: number;
  owner: number;
  rated: number;
  /** Sites that only cover a state other than the place's. */
  otherState: number;
}

export function sourceTotals(list: Source[], terms: SearchTerms): SourceTotals {
  const t: SourceTotals = {
    total: list.length,
    property: 0,
    deals: 0,
    byPlace: 0,
    searchedNow: 0,
    needsAccount: 0,
    paused: 0,
    owner: 0,
    rated: 0,
    otherState: 0,
  };
  for (const s of list) {
    if (s.app === "property") t.property++;
    else t.deals++;
    if (s.searchUrl) t.byPlace++;
    if (s.searchUrl && opensLine(s, terms).searched) t.searchedNow++;
    if (otherState(s, terms.stateName)) t.otherState++;
    if (s.needsAccount) t.needsAccount++;
    if (s.paused) t.paused++;
    if (s.origin === "owner") t.owner++;
    if (s.rating) t.rated++;
  }
  return t;
}

/** The kinds on the spectrum, in list order, each with how many ticks it spans. */
export function kindRuns(
  sorted: Source[],
): { app: SourceApp; kind: string; count: number; byPlace: number }[] {
  const out: {
    app: SourceApp;
    kind: string;
    count: number;
    byPlace: number;
  }[] = [];
  for (const s of sorted) {
    const last = out[out.length - 1];
    if (last && last.kind === s.category && last.app === s.app) {
      last.count++;
      if (s.searchUrl) last.byPlace++;
    } else
      out.push({
        app: s.app,
        kind: s.category,
        count: 1,
        byPlace: s.searchUrl ? 1 : 0,
      });
  }
  return out;
}

const US_STATES = [
  "Alabama",
  "Alaska",
  "Arizona",
  "Arkansas",
  "California",
  "Colorado",
  "Connecticut",
  "Delaware",
  "Florida",
  "Georgia",
  "Hawaii",
  "Idaho",
  "Illinois",
  "Indiana",
  "Iowa",
  "Kansas",
  "Kentucky",
  "Louisiana",
  "Maine",
  "Maryland",
  "Massachusetts",
  "Michigan",
  "Minnesota",
  "Mississippi",
  "Missouri",
  "Montana",
  "Nebraska",
  "Nevada",
  "New Hampshire",
  "New Jersey",
  "New Mexico",
  "New York",
  "North Carolina",
  "North Dakota",
  "Ohio",
  "Oklahoma",
  "Oregon",
  "Pennsylvania",
  "Rhode Island",
  "South Carolina",
  "South Dakota",
  "Tennessee",
  "Texas",
  "Utah",
  "Vermont",
  "Virginia",
  "Washington",
  "West Virginia",
  "Wisconsin",
  "Wyoming",
].sort((a, b) => b.length - a.length);

/**
 * The one state a source covers, when its name or reach names one
 * ("RealAuction RealTaxLien - Arizona", "by county (Texas)"); null for a
 * source that is national or reaches by place.
 */
export function sourceState(s: Pick<Source, "name" | "reach">): string | null {
  const text = `${s.name} ${s.reach ?? ""}`;
  for (const st of US_STATES) {
    if (new RegExp(`(^|[^A-Za-z])${st}([^A-Za-z]|$)`).test(text)) {
      // "West Virginia" must not also read as "Virginia": longest names are tried first.
      return st;
    }
  }
  return null;
}

/** True when the source only covers a state other than the place's. */
export function otherState(
  s: Pick<Source, "name" | "reach">,
  stateName: string | undefined,
): string | null {
  const st = sourceState(s);
  return st && stateName && st.toLowerCase() !== stateName.toLowerCase()
    ? st
    : null;
}

const PLACEHOLDER = /\{(zip|q|city|state|stateName|county)\}/g;

export type TemplatePart =
  { text: string } | { key: keyof SearchTerms; value: string | null };

/**
 * A search link cut into literal text and placeholders, each placeholder
 * carrying the value it will be filled with (null = nothing to fill it with).
 * Mirrors fillSearchUrl's rule: a value inside the host is lower-cased and joined.
 */
export function templateParts(
  template: string,
  terms: SearchTerms,
): TemplatePart[] {
  const parts: TemplatePart[] = [];
  let last = 0;
  const scheme = template.indexOf("//");
  const hostEnd = template.indexOf("/", scheme + 2);
  for (const m of template.matchAll(PLACEHOLDER)) {
    const at = m.index ?? 0;
    if (at > last) parts.push({ text: template.slice(last, at) });
    const key = m[1] as keyof SearchTerms;
    const raw = (terms[key] ?? "").toString().trim();
    const inHost = scheme >= 0 && at > scheme && (hostEnd < 0 || at < hostEnd);
    parts.push({
      key,
      value: raw
        ? inHost
          ? raw.toLowerCase().replace(/[^a-z0-9]/g, "")
          : encodeURIComponent(raw)
        : null,
    });
    last = at + m[0].length;
  }
  if (last < template.length) parts.push({ text: template.slice(last) });
  return parts;
}

/** What a row's link opens, in words for the small line under it. */
export function opensLine(
  s: Source,
  terms: SearchTerms,
): {
  href: string;
  searched: boolean;
  label: string;
  hint: string;
  needs: boolean;
} {
  // A one-state site is never "searched" for a place in another state — that link would be the wrong county's.
  const away = otherState(s, terms.stateName);
  if (away)
    return {
      href: s.url,
      searched: false,
      label: hostLabel(s.url),
      hint: `${away} only · home page`,
      needs: false,
    };
  const o = openUrl(s, terms);
  const host = hostLabel(o.href);
  if (o.searched) {
    const tpl = s.searchUrl ?? "";
    const what = tpl.includes("{zip}")
      ? terms.zip
      : tpl.includes("{q}")
        ? `“${terms.q}”`
        : tpl.includes("{county}")
          ? `${terms.county} County`
          : tpl.includes("{city}")
            ? terms.city
            : terms.stateName || terms.state;
    return {
      href: o.href,
      searched: true,
      label: what ? `${host} · ${what}` : host,
      hint: "Opens searched",
      needs: false,
    };
  }
  if (s.searchUrl) {
    const missing = templateParts(s.searchUrl, terms)
      .filter(
        (p): p is { key: keyof SearchTerms; value: null } =>
          "key" in p && p.value == null,
      )
      .map((p) => p.key);
    const word = missing.includes("q")
      ? "Type a word to search it"
      : missing.includes("zip")
        ? "Set a zip to search it"
        : `Home page · no ${missing[0] === "stateName" ? "state" : missing[0]} yet`;
    return {
      href: o.href,
      searched: false,
      label: host,
      hint: word,
      needs: true,
    };
  }
  return {
    href: o.href,
    searched: false,
    label: host,
    hint: "Home page",
    needs: false,
  };
}

export function hostLabel(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}
