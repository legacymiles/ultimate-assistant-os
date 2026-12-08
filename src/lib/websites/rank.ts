// ---------------------------------------------------------------------------
// Websites — searching and sorting, on device.
//
// This is the retrieval half of the RAG chat AND the search box, which is on
// purpose: the shortlist the model is asked about is produced by exactly the
// rule that produced the list the owner can see, so an answer never cites
// something the search box would have hidden. It is pure and tested, so the
// library still finds things with no key, no network and no embeddings — the
// chat then answers extractively instead of silently returning nothing.
//
// The fusion rule is the one Jarvis's memory already uses (reciprocal rank
// fusion, lib/jarvis/rank.ts), so there is one ranking idea in the app.
// ---------------------------------------------------------------------------

import { keywordScore, rrf, tokens } from "@/lib/jarvis/rank";
import type { Website } from "./types";

export type SortKey = "relevance" | "added" | "alpha" | "visited";

export interface WebsiteFilter {
  query?: string;
  category?: string | null;
  subcategory?: string | null;
  /** Every tag must match — stacking tags narrows, it does not widen. */
  tags?: string[];
  domain?: string | null;
  /** A folder or list name from `placeCounts`. */
  place?: string | null;
  favoritesOnly?: boolean;
  /** Only sites that have actually been opened from here. */
  visitedOnly?: boolean;
  /** Only the ones whose page is gone, so they can be fixed or dropped. */
  deadOnly?: boolean;
  /**
   * Include addresses that are only MENTIONED inside something else — a note's
   * body, a message, a paragraph of a memory. Off by default, because a site
   * the owner cannot point at in their own Jarvis has no business sitting in a
   * library of sites they saved.
   */
  showMentioned?: boolean;
}

/** Everything about a site that a word could match, weighted by how telling it is. */
function fields(site: Website): { text: string; weight: number }[] {
  return [
    { text: site.title, weight: 3 },
    { text: site.domain.replace(/[.-]/g, " "), weight: 2.5 },
    { text: site.allTags.join(" "), weight: 2 },
    { text: `${site.category} ${site.subcategory}`, weight: 2 },
    { text: site.searchTerms.join(" "), weight: 2 },
    { text: site.products.join(" "), weight: 1.8 },
    { text: site.purpose, weight: 1.5 },
    { text: site.topics.join(" "), weight: 1.2 },
    { text: site.summary, weight: 1 },
    { text: site.description, weight: 1 },
    { text: site.sources.map((s) => `${s.label} ${s.title ?? ""}`).join(" "), weight: 0.8 },
    { text: site.url, weight: 0.6 },
  ];
}

/**
 * 0–1 for how well a site answers a question. The weights matter more than
 * their exact values: a tag hit must beat a passing mention in a summary, or
 * "printing suppliers" returns every page that happens to say "print".
 */
export function scoreWebsite(query: string, site: Website): number {
  const q = tokens(query);
  if (!q.length) return 0;
  let total = 0;
  let max = 0;
  for (const f of fields(site)) {
    max += f.weight;
    if (!f.text) continue;
    total += f.weight * keywordScore(query, { title: "", content: f.text });
  }
  const base = max ? total / max : 0;
  // A phrase that appears whole is worth more than its words scattered about.
  const phrase = query.trim().toLowerCase();
  const whole = phrase.length > 4 && fields(site).some((f) => f.text.toLowerCase().includes(phrase));
  return Math.min(1, base * 3 + (whole ? 0.25 : 0));
}

export function matchesFilter(site: Website, f: WebsiteFilter): boolean {
  if (!f.showMentioned && !site.saved) return false;
  if (f.category && site.category !== f.category) return false;
  if (f.subcategory && site.subcategory !== f.subcategory) return false;
  if (f.domain && site.domain !== f.domain) return false;
  if (f.favoritesOnly && !site.favorite) return false;
  if (f.visitedOnly && site.visits <= 0) return false;
  if (f.deadOnly && site.status !== "dead") return false;
  if (f.place && !site.sources.some((s) => s.label === f.place)) return false;
  if (f.tags?.length) {
    const have = new Set(site.allTags.map((t) => t.toLowerCase()));
    if (!f.tags.every((t) => have.has(t.toLowerCase()))) return false;
  }
  return true;
}

export function sortWebsites(sites: Website[], key: SortKey, query = ""): Website[] {
  const out = [...sites];
  switch (key) {
    case "alpha":
      return out.sort((a, b) => a.title.localeCompare(b.title, undefined, { sensitivity: "base" }));
    case "added":
      return out.sort((a, b) => (b.lastSeen || "").localeCompare(a.lastSeen || ""));
    case "visited":
      return out.sort(
        (a, b) =>
          b.visits - a.visits ||
          (b.lastVisitedAt ?? "").localeCompare(a.lastVisitedAt ?? "") ||
          a.title.localeCompare(b.title),
      );
    default:
      // With nothing typed, "relevance" has nothing to rank by, so it means
      // what the owner would expect: favourites, then the ones they open.
      if (!query.trim()) {
        return out.sort(
          (a, b) =>
            Number(b.favorite) - Number(a.favorite) ||
            b.visits - a.visits ||
            (b.lastSeen || "").localeCompare(a.lastSeen || ""),
        );
      }
      return out
        .map((s) => ({ s, score: scoreWebsite(query, s) + (s.favorite ? 0.05 : 0) }))
        .sort((a, b) => b.score - a.score || a.s.title.localeCompare(b.s.title))
        .map((r) => r.s);
  }
}

export function searchWebsites(
  sites: Website[],
  filter: WebsiteFilter,
  sort: SortKey = "relevance",
): Website[] {
  const query = (filter.query ?? "").trim();
  let out = sites.filter((s) => matchesFilter(s, filter));
  if (query) {
    const scored = out.map((s) => ({ s, score: scoreWebsite(query, s) }));
    const anyHit = scored.some((r) => r.score > 0);
    // A search that matches nothing shows nothing. Showing the whole library
    // under a typed query reads as a broken search.
    out = anyHit ? scored.filter((r) => r.score > 0.02).map((r) => r.s) : [];
  }
  return sortWebsites(out, sort, query);
}

/**
 * The shortlist handed to the model, and the only thing that leaves the
 * device. Capped, because a thousand sites is neither affordable nor better.
 */
export function shortlistFor(sites: Website[], question: string, k = 14): Website[] {
  const byWords = sortWebsites(sites, "relevance", question)
    .filter((s) => scoreWebsite(question, s) > 0)
    .slice(0, k * 2)
    .map((s) => s.key);
  // A second list by tag/category hit alone, so "printing suppliers" surfaces
  // the sites filed under printing even when their text never says the word.
  //
  // It is RANKED by how many of the question's words the facets cover, not
  // left in library order. Unranked, the first site that happened to share one
  // word took rank 1 in this list and outranked the site the word search had
  // put first — which is exactly how "wholesale picture frames" came back with
  // the printer above the frame supplier.
  const q = new Set(tokens(question));
  const byFacet = sites
    .map((s) => {
      const facetWords = new Set(
        [...s.allTags, s.category, s.subcategory].flatMap((t) => tokens(t)),
      );
      let hits = 0;
      for (const w of q) if (facetWords.has(w)) hits += 1;
      return { key: s.key, hits };
    })
    .filter((r) => r.hits > 0)
    .sort((a, b) => b.hits - a.hits || a.key.localeCompare(b.key))
    .slice(0, k * 2)
    .map((r) => r.key);

  const index = new Map(sites.map((s) => [s.key, s]));
  const fused = rrf([byWords, byFacet])
    .slice(0, k)
    .map(({ id }) => index.get(id))
    .filter((s): s is Website => Boolean(s));
  // Never hand over nothing: with no word in common, the owner's favourites
  // and most-opened sites are a better guess than an empty prompt.
  if (fused.length) return fused;
  return sortWebsites(sites, "relevance").slice(0, Math.min(k, 8));
}
