// ---------------------------------------------------------------------------
// Narrowing the cloud. Pure, so every filter is tested rather than clicked.
//
// One rule runs through all of it: a filter REMOVES points, it never recolours
// or re-ranks the ones that survive. "Free only" must not change which model is
// on the best-value frontier, because the frontier is a fact about the whole
// field and a filtered frontier would quietly claim a $0 model beats
// everything when all it beat was the other $0 models. So filtering happens
// before the plot is built, and the plot is told which metric to draw — but the
// page also keeps the unfiltered count beside every number, so a thin graph
// always says what it is thin of.
// ---------------------------------------------------------------------------

import type { LlmPoint } from "./types";

export interface GraphFilters {
  query: string;
  /** Free only — the owner's headline filter. */
  freeOnly: boolean;
  /** Open weights only. */
  openOnly: boolean;
  /** Listed on OpenRouter within this many days; 0 = any time. */
  within: number;
  /**
   * Show the `:batch` and other re-listings of a model already on the graph.
   * Off by default: 92 of OpenRouter's 474 listings are batch copies at half
   * price, and left on they double the cloud with points that teach nothing
   * the base listing does not.
   */
  showVariants: boolean;
  /** One maker, by id prefix; "" = all. */
  vendor: string;
}

export const NO_FILTERS: GraphFilters = {
  query: "",
  freeOnly: false,
  openOnly: false,
  within: 0,
  showVariants: false,
  vendor: "",
};

export function filtersActive(f: GraphFilters): boolean {
  return (
    f.query.trim() !== "" ||
    f.freeOnly ||
    f.openOnly ||
    f.within > 0 ||
    f.showVariants ||
    f.vendor !== ""
  );
}

/**
 * Does the typed text match this model?
 *
 * Matched against the id as well as the name because the two differ in ways
 * people type: the name is "Anthropic: Claude Fable 5.2" and half the world
 * searches "claude-fable". Spaces, colons and hyphens are all stripped from
 * both sides so "gpt 6.2" finds `openai/gpt-6.2-astra`.
 */
export function matches(p: LlmPoint, query: string): boolean {
  const q = query.trim().toLowerCase().replace(/[\s:_-]+/g, "");
  if (!q) return true;
  const hay = `${p.name} ${p.id} ${p.vendor}`.toLowerCase().replace(/[\s:_/-]+/g, "");
  return hay.includes(q);
}

export function applyFilters(points: LlmPoint[], f: GraphFilters): LlmPoint[] {
  return points.filter((p) => {
    if (!f.showVariants && (p.variant === "batch" || p.variant === "other")) return false;
    if (f.freeOnly && p.tier !== "free") return false;
    if (f.openOnly && !p.openWeights) return false;
    if (f.within > 0 && p.ageDays > f.within) return false;
    if (f.vendor && p.vendor !== f.vendor) return false;
    if (!matches(p, f.query)) return false;
    return true;
  });
}

/** Makers on the graph, most models first — what the "by maker" picker lists. */
export function vendorsOf(points: LlmPoint[]): { id: string; count: number }[] {
  const n = new Map<string, number>();
  for (const p of points) n.set(p.vendor, (n.get(p.vendor) ?? 0) + 1);
  return [...n.entries()]
    .map(([id, count]) => ({ id, count }))
    .sort((a, b) => b.count - a.count || a.id.localeCompare(b.id));
}

export type SortKey = "score" | "price" | "new" | "name" | "context";

/**
 * The table view's order.
 *
 * `score` puts the unmeasured models at the BOTTOM rather than treating a
 * missing number as zero — the same rule as the graph, which does not plot
 * them at all. A model nobody has benchmarked is not the worst model.
 */
export function sortPoints(points: LlmPoint[], key: SortKey, metric: string): LlmPoint[] {
  const v = (p: LlmPoint) => p.metrics[metric];
  const out = [...points];
  switch (key) {
    case "price":
      return out.sort((a, b) => a.blended - b.blended || a.name.localeCompare(b.name));
    case "new":
      return out.sort((a, b) => b.listedAt.localeCompare(a.listedAt));
    case "name":
      return out.sort((a, b) => a.name.localeCompare(b.name));
    case "context":
      return out.sort((a, b) => b.context - a.context || a.name.localeCompare(b.name));
    case "score":
    default:
      return out.sort((a, b) => {
        const av = v(a);
        const bv = v(b);
        if (av === undefined && bv === undefined) return a.name.localeCompare(b.name);
        if (av === undefined) return 1;
        if (bv === undefined) return -1;
        return bv - av || a.blended - b.blended;
      });
  }
}

/**
 * The cheapest model within reach of the best score — the line the page prints
 * above the graph.
 *
 * "Within reach" is 90% of the top score on this metric. That is a stated
 * threshold rather than a clever one: the point of the sentence is to name the
 * model that makes the frontier worth looking at, and anything inside a tenth
 * of the leader is a real answer to "what should I actually use".
 */
export function bestValue(
  points: LlmPoint[],
  metric: string,
  reach = 0.9,
  /**
   * What "cheaper" means here. Defaults to price per million tokens; the
   * graph passes cost per task, so the sentence over the chart and the dots
   * under it are measuring the same thing. They disagreed for one build and
   * the sentence named a model that was not the leftmost near the top.
   */
  xOf: (p: LlmPoint) => number = (p) => p.blended,
): { pick: LlmPoint; leader: LlmPoint; savesPct: number } | null {
  const scored = points.filter((p) => p.metrics[metric] !== undefined);
  if (scored.length < 2) return null;
  const leader = scored.reduce((a, b) => (b.metrics[metric] > a.metrics[metric] ? b : a));
  const bar = leader.metrics[metric] * reach;
  const near = scored.filter((p) => p.metrics[metric] >= bar);
  const pick = near.reduce((a, b) => (xOf(b) < xOf(a) ? b : a));
  if (pick.id === leader.id) return null;
  const lead = xOf(leader);
  const savesPct = lead > 0 ? Math.round(((lead - xOf(pick)) / lead) * 100) : 0;
  return { pick, leader, savesPct };
}
