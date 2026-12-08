// ---------------------------------------------------------------------------
// Websites — folding the three layers into one row.
//
// Precedence, and it only goes one way:
//   the owner's override  >  the AI's enrichment  >  what the source said
//
// That order is the whole reason enrichment can be re-run whenever a page
// changes without ever undoing a correction. Pure, so the rule is testable.
// ---------------------------------------------------------------------------

import type { Website, WebsiteEnrichment, WebsiteRecord, WebsitesData } from "./types";
import { canonicalCategory, UNCATEGORISED } from "./types";

/**
 * A page's <title> as a name: "PictureFrames.com | Custom Frames & Framing"
 * is a headline, and only the part before the separator is the shop.
 */
export function titleFromPage(pageTitle: string | undefined): string {
  const head = (pageTitle ?? "").split(/\s[|–—·]\s|\s-\s/)[0].trim();
  return head.length >= 2 && head.length <= 60 ? head : "";
}

function uniq(values: (string | undefined)[]): string[] {
  const seen = new Map<string, string>();
  for (const v of values) {
    const t = (v ?? "").trim();
    if (!t) continue;
    const k = t.toLowerCase();
    if (!seen.has(k)) seen.set(k, t);
  }
  return [...seen.values()];
}

export function mergeWebsite(
  record: WebsiteRecord,
  enrichment: WebsiteEnrichment | undefined,
  data: WebsitesData,
): Website {
  const o = data.overrides[record.key] ?? {};
  const e = enrichment ?? null;

  return {
    ...record,
    // Precedence for the name: what the owner typed, then what a record that
    // actually names the site called it, then the page's own title, then the
    // domain. Only the last of those is ever replaced by the page.
    title:
      (o.title ?? "").trim() ||
      (record.titleIsGuess ? titleFromPage(e?.pageTitle) || record.title : record.title),
    description: (o.description ?? "").trim() || e?.summary || record.description,
    // Snapped here as well as at parse time, so a category already cached in
    // its mangled form merges with the real one without a re-index.
    category: canonicalCategory((o.category ?? "").trim() || e?.category),
    subcategory: (o.subcategory ?? "").trim() || e?.subcategory || "",
    // An edited tag list is the owner's and replaces everything. Otherwise the
    // inherited tags and the generated ones both show: the folder's own word
    // for a site is often the one they will search for.
    allTags: o.tags ? uniq(o.tags) : uniq([...record.tags, ...(e?.tags ?? [])]),
    products: e?.products ?? [],
    topics: e?.topics ?? [],
    purpose: e?.purpose ?? "",
    summary: e?.summary ?? "",
    searchTerms: e?.searchTerms ?? [],
    favorite: o.favorite === true,
    visits: o.visits ?? 0,
    lastVisitedAt: o.lastVisitedAt,
    index: e,
    status: e ? e.status : "pending",
  };
}

export function mergeAll(records: WebsiteRecord[], data: WebsitesData): Website[] {
  return records
    .map((r) => mergeWebsite(r, data.enrichment[r.key], data))
    .filter((w) => data.overrides[w.key]?.hidden !== true);
}

/** Every category in play, with counts — the Categories view reads this. */
export function categoryTree(
  sites: Website[],
  custom: string[] = [],
): { name: string; count: number; subs: { name: string; count: number }[] }[] {
  const tree = new Map<string, Map<string, number>>();
  const ensure = (name: string) => {
    let subs = tree.get(name);
    if (!subs) {
      subs = new Map();
      tree.set(name, subs);
    }
    return subs;
  };
  for (const c of custom) ensure(c);
  for (const s of sites) {
    const subs = ensure(s.category || UNCATEGORISED);
    const sub = s.subcategory.trim();
    if (sub) subs.set(sub, (subs.get(sub) ?? 0) + 1);
  }
  const counts = new Map<string, number>();
  for (const s of sites) counts.set(s.category || UNCATEGORISED, (counts.get(s.category || UNCATEGORISED) ?? 0) + 1);

  return [...tree.entries()]
    .map(([name, subs]) => ({
      name,
      count: counts.get(name) ?? 0,
      subs: [...subs.entries()]
        .map(([n, count]) => ({ name: n, count }))
        .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name)),
    }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}

/** Tag cloud, biggest first. */
export function tagCounts(sites: Website[]): { name: string; count: number }[] {
  const counts = new Map<string, { name: string; count: number }>();
  for (const s of sites) {
    for (const t of s.allTags) {
      const k = t.toLowerCase();
      const row = counts.get(k);
      if (row) row.count += 1;
      else counts.set(k, { name: t, count: 1 });
    }
  }
  return [...counts.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}

/** Domains, biggest first — "everything I saved from alibaba.com". */
export function domainCounts(sites: Website[]): { name: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const s of sites) counts.set(s.domain, (counts.get(s.domain) ?? 0) + 1);
  return [...counts.entries()]
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}

/** The folders and lists sites came from, biggest first. */
export function placeCounts(sites: Website[]): { name: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const s of sites) {
    for (const place of new Set(s.sources.map((x) => x.label))) {
      counts.set(place, (counts.get(place) ?? 0) + 1);
    }
  }
  return [...counts.entries()]
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}
