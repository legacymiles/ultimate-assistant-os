// ---------------------------------------------------------------------------
// Turning points into geometry. Pure, so the layout is tested rather than
// eyeballed in a browser.
//
// Two things about this chart are not standard and both are forced by the data:
//
// 1. THE PRICE AXIS IS LOGARITHMIC. Models run from $0.017 to $20 per million
//    tokens — a factor of 1,200. On a linear axis every model under a dollar
//    piles into the first 5% of the width and the graph answers nothing. On a
//    log axis $0.02 -> $0.20 takes the same space as $2 -> $20, which is the
//    truth about buying tokens: what matters is the multiple, not the
//    difference.
//
// 2. FREE GETS ITS OWN LANE. log(0) is negative infinity, so a free model has
//    no position on a price axis at all. The usual fudges are both lies: plot
//    it at the cheapest paid price and it looks like it costs that; clamp it to
//    the axis start and it looks like it nearly costs that. So free models sit
//    in a lane of their own to the left of the axis, behind a visible break,
//    and the axis proper begins at the cheapest price anyone charges. The gap
//    is drawn, not hidden, because "free" and "almost free" are the distinction
//    the owner opened this graph to see.
// ---------------------------------------------------------------------------

import type { LlmPoint } from "./types";

export interface Dot {
  point: LlmPoint;
  /** Pixel centre inside the plot area. */
  cx: number;
  cy: number;
  r: number;
  /** On the best-value frontier — nothing is both cheaper and better. */
  best: boolean;
}

export interface Tick {
  /** Pixel position along the axis. */
  at: number;
  label: string;
  /** Kept first when the axis runs out of room. */
  major?: boolean;
}

export interface Plot {
  dots: Dot[];
  xTicks: Tick[];
  yTicks: Tick[];
  /** The frontier as an SVG polyline, cheapest first. Empty when under 2 dots. */
  frontier: string;
  /**
   * Where the free lane sits, and where the log axis starts.
   *
   * `breakAt` is null when EVERYTHING on the graph is free — with Free only
   * on there is no paid model left, so there is no price axis to break away
   * from, and the lane takes the whole width. Drawing the ruler anyway put
   * $0.01-$1 ticks under a chart where nothing costs anything, which is a
   * price axis asserting prices that are not there.
   */
  freeLane: { x: number; breakAt: number | null } | null;
  /** Plot area in pixels — the component draws its frame from this. */
  area: { x: number; y: number; w: number; h: number };
  /** Models with no number for this metric. Counted, named, never plotted. */
  unplotted: LlmPoint[];
  /** The metric range actually drawn. */
  yRange: [number, number];
  /** The price range actually drawn, excluding free. */
  xRange: [number, number];
}

export interface PlotOptions {
  metric: string;
  width: number;
  height: number;
  /** Room for the axes and their labels. */
  pad?: { top: number; right: number; bottom: number; left: number };
  /**
   * The ids on the best-value frontier, when it was worked out over a wider
   * set than the one being drawn.
   *
   * The frontier is a claim about the whole field — "nothing is both cheaper
   * and better than this" — so it must not be recomputed inside a filter.
   * Worked out over the filtered points, "Free only" crowned four free models
   * as best value when all they had beaten was each other. The page therefore
   * computes it once over every listing in scope and passes the answer in;
   * only the members that survive the filter are drawn.
   *
   * Left out, the frontier is computed from the points given — which is the
   * right default for a caller that is already showing everything.
   */
  frontierIds?: ReadonlySet<string>;
  /**
   * What goes across. Defaults to price per million tokens.
   *
   * The graph now measures a whole task instead — `costPerTask` in
   * `families.ts` — because nobody buys a million tokens, they run a job, and
   * a model that is cheap to read and dear to write looks cheap per million
   * and is not. The scale machinery does not care which number it is given,
   * so it takes an accessor rather than growing a second copy of itself.
   */
  xOf?: (p: LlmPoint) => number;
  /** How to write a tick. Defaults to the per-million price format. */
  xTickLabel?: (v: number) => string;
}

const DEFAULT_PAD = { top: 18, right: 22, bottom: 52, left: 64 };

/** The free lane's share of the plot width. Enough for a labelled column. */
const FREE_LANE_SHARE = 0.11;

/** Dot radius. 7 px clears the dataviz 8 px minimum marker as a 14 px target. */
const DOT_R = 7;

export function priceLabel(v: number): string {
  if (v === 0) return "Free";
  if (v < 0.01) return `$${v.toFixed(4)}`;
  if (v < 1) return `$${v.toFixed(2)}`;
  if (v < 10) return `$${v.toFixed(2).replace(/0$/, "")}`;
  return `$${Math.round(v)}`;
}

/**
 * Ticks at 1, 2 and 5 per decade — the standard log ruler.
 *
 * Decades alone ($0.01, $0.1, $1, $10) give four labels across the whole width
 * and leave a reader unable to place a dot. Every 1-2-5 step is roughly even
 * spacing and keeps the labels short.
 */
export function logTicks(lo: number, hi: number): number[] {
  if (!(lo > 0) || !(hi > lo)) return [];
  const out: number[] = [];
  const first = Math.floor(Math.log10(lo));
  const last = Math.ceil(Math.log10(hi));
  for (let d = first; d <= last; d++) {
    for (const m of [1, 2, 5]) {
      const v = m * 10 ** d;
      if (v >= lo * 0.999 && v <= hi * 1.001) out.push(v);
    }
  }
  return out;
}

/** Round linear ticks over a metric's range — about `want` of them. */
export function linearTicks(lo: number, hi: number, want = 5): number[] {
  if (!(hi > lo)) return [lo];
  const raw = (hi - lo) / want;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? 10 * mag;
  const out: number[] = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi + step * 0.001; v += step) {
    out.push(Math.round(v * 1e6) / 1e6);
  }
  return out;
}

/**
 * The best-value frontier: models nothing beats on BOTH price and score.
 *
 * Walk cheapest to dearest keeping a running best score; a model joins the
 * frontier only if it beats everything cheaper. Everything off the frontier
 * has something that is at once cheaper and better, which is what makes this
 * the one line on the chart worth drawing — it is not a trend or a fit, it is
 * a statement about every dot below it.
 *
 * Ties on price are resolved by taking the better score first, so a $0 model
 * that is beaten by another $0 model does not claim the corner.
 */
export function frontierOf(
  points: LlmPoint[],
  metric: string,
  /**
   * What "cheaper" means. Defaults to price per million, which is what this
   * returned before the x-axis learned to measure a whole task — and the
   * frontier has to be computed on whatever the chart is actually drawing, or
   * it crowns models that are not leftmost on screen.
   */
  xOf: (p: LlmPoint) => number = (p) => p.blended,
): LlmPoint[] {
  const scored = points
    .filter((p) => p.metrics[metric] !== undefined)
    .sort((a, b) => xOf(a) - xOf(b) || b.metrics[metric] - a.metrics[metric]);
  const out: LlmPoint[] = [];
  let best = -Infinity;
  for (const p of scored) {
    const v = p.metrics[metric];
    if (v > best) {
      best = v;
      out.push(p);
    }
  }
  return out;
}

/**
 * Drop the labels that would collide, keeping the ones that carry most.
 *
 * On a phone the 1-2-5 ruler puts nine labels across 300 px and they run
 * together into "$0.0$0.0$0.2$0.5$1.$2.$5" — an axis you cannot read is worse
 * than a coarse one, because it still looks like it is telling you something.
 *
 * Decades are kept in preference to the 2 and 5 steps between them: a reader
 * who can see $0.01, $0.1, $1 and $10 can place any dot, and the in-between
 * labels are a refinement, not the structure. `minGap` is the width of the
 * widest label plus breathing room.
 */
export function thinTicks(ticks: Tick[], minGap: number, isMajor: (t: Tick) => boolean): Tick[] {
  const fits = (list: Tick[]) => list.every((t, i) => i === 0 || t.at - list[i - 1].at >= minGap);
  if (fits(ticks)) return ticks;
  const majors = ticks.filter(isMajor);
  if (majors.length > 1 && fits(majors)) return majors;
  // Still tight: take every other major, which on a price axis is every
  // hundredfold — coarse, but each label is readable and true.
  const every2 = majors.filter((_, i) => i % 2 === 0);
  if (every2.length > 1 && fits(every2)) return every2;
  return majors.length ? [majors[0], majors[majors.length - 1]] : ticks.slice(0, 1);
}

/** A power of ten — the labels an axis keeps when room runs out. */
function isDecade(v: number): boolean {
  const l = Math.log10(v);
  return Math.abs(l - Math.round(l)) < 1e-9;
}

export function buildPlot(points: LlmPoint[], opts: PlotOptions): Plot {
  const pad = opts.pad ?? DEFAULT_PAD;
  const area = {
    x: pad.left,
    y: pad.top,
    w: Math.max(1, opts.width - pad.left - pad.right),
    h: Math.max(1, opts.height - pad.top - pad.bottom),
  };

  const metric = opts.metric;
  const xv = opts.xOf ?? ((p: LlmPoint) => p.blended);
  const tickLabel = opts.xTickLabel ?? priceLabel;
  const scored = points.filter((p) => p.metrics[metric] !== undefined);
  const unplotted = points.filter((p) => p.metrics[metric] === undefined);

  // ----- y: the metric, linear ---------------------------------------------
  const vals = scored.map((p) => p.metrics[metric]);
  // A single point, or none, still needs a readable axis rather than a divide
  // by zero, so the range falls back to a sane window around what is there.
  const vLo = vals.length ? Math.min(...vals) : 0;
  const vHi = vals.length ? Math.max(...vals) : 100;
  const span = vHi - vLo || Math.max(1, vHi * 0.1) || 1;
  const yLo = Math.max(0, vLo - span * 0.08);
  const yHi = vHi + span * 0.08;
  const toY = (v: number) => area.y + area.h - ((v - yLo) / (yHi - yLo)) * area.h;

  // ----- x: free lane, then the log axis -----------------------------------
  const paid = scored.filter((p) => xv(p) > 0).map((p) => xv(p));
  const anyFree = scored.some((p) => xv(p) === 0);
  const pLo = paid.length ? Math.min(...paid) : 0.01;
  const pHi = paid.length ? Math.max(...paid) : 1;
  // Pad the log range by a tenth of a decade so the cheapest and dearest dots
  // are not cut in half by the plot frame.
  const lLo = Math.log10(pLo) - 0.1;
  const lHi = Math.log10(pHi === pLo ? pHi * 2 : pHi) + 0.1;

  // Nothing paid left to plot: the lane is the whole chart.
  const onlyFree = anyFree && paid.length === 0;
  const laneW = anyFree ? (onlyFree ? area.w : area.w * FREE_LANE_SHARE) : 0;
  const axisX = area.x + laneW;
  const axisW = Math.max(1, area.w - laneW);
  const toX = (v: number) =>
    v === 0 ? area.x + laneW / 2 : axisX + ((Math.log10(v) - lLo) / (lHi - lLo)) * axisW;

  const front = opts.frontierIds ?? new Set(frontierOf(scored, metric, xv).map((p) => p.id));

  const dots: Dot[] = scored.map((p) => ({
    point: p,
    cx: toX(xv(p)),
    cy: toY(p.metrics[metric]),
    r: DOT_R,
    best: front.has(p.id),
  }));

  // Cheapest first, so the line never doubles back on itself — and only
  // through the members actually on screen, since a point that was filtered
  // out has no position to draw through.
  const onLine = scored
    .filter((p) => front.has(p.id))
    .sort((a, b) => xv(a) - xv(b) || b.metrics[metric] - a.metrics[metric]);
  const frontier = onLine
    .map((p) => `${toX(xv(p)).toFixed(1)},${toY(p.metrics[metric]).toFixed(1)}`)
    .join(" ");

  return {
    dots,
    xTicks: onlyFree
      ? []
      : thinTicks(
          logTicks(10 ** lLo, 10 ** lHi).map((v) => ({ at: toX(v), label: tickLabel(v), major: isDecade(v) })),
          // The widest label is "$0.0017"; 56 px clears it at 15 px type.
          56,
          (t) => t.major === true,
        ),
    yTicks: linearTicks(yLo, yHi).map((v) => ({ at: toY(v), label: String(v) })),
    frontier: onLine.length > 1 ? frontier : "",
    freeLane: anyFree ? { x: area.x + laneW / 2, breakAt: onlyFree ? null : axisX - 6 } : null,
    area,
    unplotted,
    yRange: [yLo, yHi],
    xRange: onlyFree ? [0, 0] : [pLo, pHi],
  };
}
