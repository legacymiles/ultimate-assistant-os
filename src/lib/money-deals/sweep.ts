// ---------------------------------------------------------------------------
// The sweep: one search across many free sites at once, through the owner's
// own search service (src/lib/search — SearXNG with fallbacks), restricted to
// each source's own host. This is how "search all free sources" works for the
// sites that will not answer a server directly: a search engine has already
// read them, so a `site:` query brings their listings back as rows.
//
// Pure: building the queries and reading prices, dates and places out of the
// snippets. The route does the searching.
// ---------------------------------------------------------------------------

import { hostOf, type Source } from "./sources";

export interface SweepRow {
  title: string;
  url: string;
  snippet: string;
  host: string;
  sourceId: string | null;
  sourceName: string;
  /** The first dollar figure found, when there is one. */
  price: number | null;
  /** Dates mentioned, ISO yyyy-mm-dd. */
  dates: string[];
}

/** Group hosts into a few OR'd site: queries — a search engine caps how long a query may be. */
export function sweepQueries(sources: Source[], terms: string, perQuery = 6): { q: string; hosts: string[] }[] {
  const hosts = [...new Set(sources.filter((s) => !s.paused).map((s) => hostOf(s.url)).filter(Boolean))];
  const out: { q: string; hosts: string[] }[] = [];
  for (let i = 0; i < hosts.length; i += perQuery) {
    const chunk = hosts.slice(i, i + perQuery);
    out.push({ q: `${terms.trim()} (${chunk.map((h) => `site:${h}`).join(" OR ")})`, hosts: chunk });
  }
  return out;
}

/** "$5,000", "$18.5k", "USD 12,500" → dollars. Ignores "$0" and silly figures. */
export function firstPrice(text: string): number | null {
  const m = text.match(/(?:\$|USD\s?)\s?(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d{1,2}))?\s?(k|K)?\b/);
  if (!m) return null;
  let n = Number(`${m[1].replace(/,/g, "")}.${m[2] ?? "0"}`);
  if (m[3]) n *= 1000;
  n = Math.round(n);
  return n > 0 && n < 50_000_000 ? n : null;
}

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

/** Dates in a snippet: "January 14, 2027", "Jan 14 2027", "1/14/2027", "2027-01-14". */
export function findDates(text: string, from = new Date()): string[] {
  const out = new Set<string>();
  const iso = (y: number, m: number, d: number) => {
    if (m < 1 || m > 12 || d < 1 || d > 31 || y < 2000 || y > 2100) return;
    out.add(`${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`);
  };
  for (const m of text.matchAll(/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(\d{4})/gi)) {
    iso(Number(m[3]), MONTHS.indexOf(m[1].slice(0, 3).toLowerCase()) + 1, Number(m[2]));
  }
  for (const m of text.matchAll(/\b(\d{1,2})\/(\d{1,2})\/(\d{4})\b/g)) iso(Number(m[3]), Number(m[1]), Number(m[2]));
  for (const m of text.matchAll(/\b(\d{4})-(\d{2})-(\d{2})\b/g)) iso(Number(m[1]), Number(m[2]), Number(m[3]));
  const today = from.toISOString().slice(0, 10);
  return [...out].filter((d) => d >= today).sort();
}

/** Search results → rows, each tied back to the source it came from. */
/** Path of a link, lower case, without a trailing slash ("" for the site root). */
function pathOf(url: string): string {
  try {
    return new URL(url).pathname.replace(/\/+$/, "").toLowerCase();
  } catch {
    return "";
  }
}

/**
 * Which of the sources on one site a result belongs to: the one whose own link
 * is the longest prefix of the result's path, else the site-wide one (its link
 * is the root), else none. Never a sibling page's name — a Cleveland tax deed
 * on Bid4Assets is not "Philadelphia Sheriff Sales".
 */
export function sourceFor(url: string, group: Source[]): Source | null {
  if (group.length === 0) return null;
  if (group.length === 1) return group[0];
  const path = pathOf(url);
  let best: Source | null = null;
  let bestLen = -1;
  for (const s of group) {
    const p = pathOf(s.url);
    if ((p === "" || path === p || path.startsWith(`${p}/`)) && p.length > bestLen) {
      best = s;
      bestLen = p.length;
    }
  }
  return best;
}

export function toSweepRows(
  results: { title: string; url: string; description: string }[],
  sources: Source[],
  from = new Date(),
): SweepRow[] {
  // Several sources can share a site (Bid4Assets has a home page, a county list
  // and a Philadelphia page): group them by host and pick per result below.
  const byHost = new Map<string, Source[]>();
  for (const s of sources) {
    const h = hostOf(s.url);
    byHost.set(h, [...(byHost.get(h) ?? []), s]);
  }
  const seen = new Set<string>();
  const rows: SweepRow[] = [];
  for (const r of results) {
    const key = r.url.replace(/[#?].*$/, "");
    if (!/^https?:\/\//.test(r.url) || seen.has(key)) continue;
    seen.add(key);
    const host = hostOf(r.url);
    // A subdomain (cuyahoga.realforeclose.com) still belongs to its source.
    const group = byHost.get(host) ?? [...byHost.entries()].find(([h]) => h && host.endsWith(`.${h}`))?.[1] ?? [];
    const src = sourceFor(r.url, group);
    const text = `${r.title} ${r.description}`;
    rows.push({
      title: r.title.trim(),
      url: r.url,
      snippet: r.description.trim().slice(0, 280),
      host,
      sourceId: src?.id ?? null,
      sourceName: src?.name ?? host,
      price: firstPrice(text),
      dates: findDates(text, from),
    });
  }
  return rows;
}

/** The searches that find a county's upcoming sales. */
export function calendarQueries(county: string, state: string, year: number): string[] {
  const c = `${county} County ${state}`;
  return [
    `${c} tax deed sale ${year} dates`,
    `${c} sheriff sale schedule ${year}`,
    `${c} tax lien certificate sale ${year}`,
    `${c} land bank properties available`,
    `${c} delinquent tax list ${year}`,
  ];
}

export type SaleKind = "tax-deed" | "tax-lien" | "sheriff-sale" | "land-bank" | "foreclosure" | "other";

/**
 * The strategy a found row is about: its own words first ("tax deed", "sheriff
 * sale"), else the category of the source it came from, else null.
 */
export function rowCategory(row: Pick<SweepRow, "title" | "snippet">, sourceCategory: string | null): string | null {
  const kind = saleKindOf(`${row.title} ${row.snippet}`);
  if (kind === "tax-deed" || kind === "tax-lien" || kind === "sheriff-sale" || kind === "land-bank") return kind;
  return sourceCategory;
}

/** Which kind of sale a result is about, from its words. */
export function saleKindOf(text: string): SaleKind {
  const t = text.toLowerCase();
  if (/tax deed|tax-deed|forfeited land|tax foreclos/.test(t)) return "tax-deed";
  if (/tax lien|lien certificate|tax certificate/.test(t)) return "tax-lien";
  if (/sheriff/.test(t)) return "sheriff-sale";
  if (/land bank|landbank/.test(t)) return "land-bank";
  if (/foreclos|trustee sale|auction\.com/.test(t)) return "foreclosure";
  return "other";
}

/**
 * Rows from a site on the source list only. Some search engines ignore a
 * "site:a OR site:b" group and answer with whatever ranks for the zip (zip-code
 * maps, city guides); those rows are not deals, so they are dropped here.
 */
export function onListOnly(rows: SweepRow[]): SweepRow[] {
  return rows.filter((r) => r.sourceId != null && !NOT_A_LISTING.test(r.title));
}

/** Pages on a good site that are not deals: the company's own pages and its articles. */
const NOT_A_LISTING =
  /\b(contact us|about us|careers?|privacy policy|terms of (use|service)|sign in|log ?in|software solutions?|press releases?|appendix|publications?|archives|research)\b/i;

/**
 * When the grouped queries came back thin, ask one site at a time — every
 * engine honours a single `site:`. National and state-wide sources go first
 * because they hold listings for any zip; sites already in the rows are skipped.
 */
export function followUpQueries(
  sources: Source[],
  terms: string,
  rows: SweepRow[],
  max = 8,
): { q: string; hosts: string[] }[] {
  const have = new Set(rows.map((r) => r.host));
  const rank = (s: Source) => (s.scope === "national" ? 0 : s.scope === "state" ? 1 : 2);
  const hosts: string[] = [];
  for (const s of [...sources].filter((s) => !s.paused).sort((a, b) => rank(a) - rank(b))) {
    const h = hostOf(s.url);
    if (!h || have.has(h) || hosts.includes(h)) continue;
    hosts.push(h);
    if (hosts.length >= max) break;
  }
  return hosts.map((h) => ({ q: `${terms.trim()} site:${h}`, hosts: [h] }));
}
