// ---------------------------------------------------------------------------
// Cost vs intelligence — what a TASK costs, and one curve per maker.
//
// The first version of this graph plotted price per million tokens and drew a
// single best-value line through the whole field. The owner's objection was
// exact: "i dont like how its all on one line", and the chart they pointed at
// (DeepSWE's Pass@1 against spend) draws one coloured curve per model with its
// variants joined, so you can see what the next tier up actually buys.
//
// Two things had to change for that, and both are in this file.
//
// 1. PRICE PER MILLION IS NOT WHAT ANYTHING COSTS. Nobody buys a million
//    tokens; they run a job. A model that charges little to read and a
//    fortune to write looks cheap per million and is not. So the x-axis is
//    now cost per task: the price of one job of a stated size.
//
//    This is arithmetic on OpenRouter's real prices — NOT a measured
//    benchmark run, which is what the chart the owner showed me plots. The
//    difference matters enough that the page says it under the chart, and the
//    task size is named on screen and switchable rather than buried here as a
//    constant nobody can see or argue with.
//
// 2. A MAKER'S MODELS ARE NOT ORDERED BY HOW SMART THEY ARE. The obvious
//    reading of "join each maker's models cheapest to dearest" draws
//    spaghetti: Anthropic's run, in price order, scores 37, 7, 55, 59, 44, 65,
//    50. I drew it that way first and it was unreadable.
//
//    So the LINE traces the maker's best-so-far as price rises — the best
//    score they will sell you at each price — and every model that cost more
//    than one of its own cheaper siblings and scored lower sits BELOW the
//    line. Nothing is hidden: the backwards steps are easier to see as dots
//    under a rising line than as a zig-zag, because the line gives the eye a
//    baseline to judge them against.
// ---------------------------------------------------------------------------

import type { LlmPoint } from "./types";

// ----- what a task is ------------------------------------------------------

export interface TaskSize {
  id: string;
  /** What the switch says — carries its own article: "An agent task". */
  label: string;
  /**
   * The same thing with no article, for a sentence that supplies its own.
   * Without this the axis read "What one an agent task costs".
   */
  noun: string;
  /** The sizes, spelled out, so the number on screen can be argued with. */
  hint: string;
  /** Input tokens one job of this kind sends. */
  inTokens: number;
  /** Output tokens it gets back. */
  outTokens: number;
}

/**
 * Three jobs, spanning the range that changes the answer.
 *
 * These are sizes, not measurements — the honest word for them is "assumption",
 * which is why each one prints its token counts next to its name. A chat turn
 * and an agent run differ by a factor of a hundred, and which model is cheapest
 * genuinely flips between them: a model with cheap input and dear output wins
 * the agent task and loses the short one.
 */
export const TASK_SIZES: readonly TaskSize[] = [
  { id: "question", label: "A question", noun: "question", hint: "2k in, 500 out", inTokens: 2_000, outTokens: 500 },
  {
    id: "document",
    label: "A long document",
    noun: "long document",
    hint: "60k in, 2k out",
    inTokens: 60_000,
    outTokens: 2_000,
  },
  {
    id: "agent",
    label: "An agent task",
    noun: "agent task",
    hint: "200k in, 25k out",
    inTokens: 200_000,
    outTokens: 25_000,
  },
] as const;

/** The agent task: the kind of work the chart the owner showed me measures. */
export const DEFAULT_TASK = "agent";

export function taskOf(id: string): TaskSize {
  return TASK_SIZES.find((t) => t.id === id) ?? TASK_SIZES[TASK_SIZES.length - 1]!;
}

/**
 * What one job of this size costs on this model, in dollars.
 *
 * Prices on a point are per million tokens, so this is
 * `(in × priceIn + out × priceOut) / 1e6` and nothing more. A free model
 * returns exactly 0 — not a rounding of a tiny number — which is what lets the
 * free lane stay a separate, honest place on a log axis.
 */
export function costPerTask(p: LlmPoint, task: TaskSize): number {
  return (task.inTokens * p.priceIn + task.outTokens * p.priceOut) / 1_000_000;
}

// ----- the ink -------------------------------------------------------------

/**
 * Five maker inks, and only five.
 *
 * Run through the dataviz validator against this app's own #0a0b0f field
 * rather than picked by eye: ten candidate hues failed the dark-mode lightness
 * band outright, six failed CVD separation, and these five pass every check
 * with one WARN (#c026d3 against #6366f1, ΔE 6.5 deuteranopia) that the
 * validator permits only when a second channel carries identity. It does —
 * every curve is labelled with its maker's name at its end.
 *
 * Eighteen makers have more than one scored model, and eighteen colours is not
 * a palette, it is a crayon box. So colour marks the makers being compared and
 * everything else is drawn in one neutral, still visible, still clickable.
 */
export const MAKER_INKS: readonly string[] = ["#e11d48", "#0ea5e9", "#6366f1", "#d97706", "#c026d3"] as const;

/** $0 a task. Reserved — never handed to a maker. */
export const FREE_INK = "#10b981";

/** Every maker that is not one of the coloured few. */
export const DIM_INK = "#8b94a7";

// ----- the curves ----------------------------------------------------------

export interface CurvePoint {
  point: LlmPoint;
  /** What one task costs here, in dollars. */
  cost: number;
  /** The score on the chosen metric. */
  score: number;
  /** $0 a task — drawn in the free lane, in FREE_INK, whatever its maker. */
  free: boolean;
}

export interface MakerCurve {
  /** The id segment — `anthropic`. */
  vendor: string;
  /** What to print — `Anthropic`, taken from OpenRouter's own model names. */
  label: string;
  ink: string;
  /** Whether this maker got one of the five inks. */
  named: boolean;
  /** Every scored model of theirs, cheapest task first. */
  all: CurvePoint[];
  /** The best-so-far line: each one beats every cheaper model of this maker. */
  rise: CurvePoint[];
  /** Cost more than a cheaper sibling and scored no better. */
  below: CurvePoint[];
}

/**
 * OpenRouter writes model names as `Anthropic: Claude Fable 5.2`, so the part
 * before the colon is the maker as the maker spells it — better than
 * title-casing the id segment, which would give "Z-ai" and "Meta-llama".
 */
export function makerLabel(points: LlmPoint[], vendor: string): string {
  for (const p of points) {
    const i = p.name.indexOf(":");
    if (i > 0) return p.name.slice(0, i).trim();
  }
  return vendor;
}

/** Strip the maker off a model's name: `Claude Fable 5.2`. */
export function modelLabel(p: LlmPoint): string {
  const i = p.name.indexOf(":");
  const rest = i > 0 ? p.name.slice(i + 1).trim() : p.name;
  return rest || p.name;
}

export interface CurveOptions {
  /** Which score goes up the side. */
  metric: string;
  task: TaskSize;
  /** How many makers get an ink of their own. Defaults to every ink there is. */
  colour?: number;
  /** Makers the reader pinned. These take the inks first, in this order. */
  pinned?: readonly string[];
}

/**
 * Group the scored models into one curve per maker.
 *
 * A maker with a single scored model still gets a curve — it is a lone dot,
 * which is the truthful drawing of "they sell one thing we have a score for".
 * Returned with the coloured makers LAST so a caller that draws in order puts
 * them on top of the neutral crowd without sorting again.
 */
export function buildCurves(points: LlmPoint[], opts: CurveOptions): MakerCurve[] {
  const { metric, task, colour = MAKER_INKS.length, pinned = [] } = opts;

  const groups = new Map<string, CurvePoint[]>();
  for (const point of points) {
    const score = point.metrics[metric];
    if (score === undefined) continue;
    const cost = costPerTask(point, task);
    const list = groups.get(point.vendor);
    const cp: CurvePoint = { point, cost, score, free: cost === 0 };
    if (list) list.push(cp);
    else groups.set(point.vendor, [cp]);
  }

  // Who gets an ink: the reader's pins first, then the makers with the most
  // scored models, because those are the ones whose shape there is anything to
  // read. Ties break on the maker's best score, then the name, so the chart
  // does not reshuffle its colours between two reads of the same data.
  const ranked = [...groups.entries()].sort((a, b) => {
    const pa = pinned.indexOf(a[0]);
    const pb = pinned.indexOf(b[0]);
    if (pa !== pb) return (pa < 0 ? Infinity : pa) - (pb < 0 ? Infinity : pb);
    if (a[1].length !== b[1].length) return b[1].length - a[1].length;
    const ba = Math.max(...a[1].map((c) => c.score));
    const bb = Math.max(...b[1].map((c) => c.score));
    if (ba !== bb) return bb - ba;
    return a[0].localeCompare(b[0]);
  });

  const chosen = ranked
    .slice(0, Math.max(0, Math.min(colour, MAKER_INKS.length)))
    .map(([vendor]) => vendor);
  const inkFor = assignInks(chosen);

  const curves: MakerCurve[] = ranked.map(([vendor, list]) => {
    const all = list.slice().sort((a, b) => a.cost - b.cost || a.score - b.score);
    const rise: CurvePoint[] = [];
    const below: CurvePoint[] = [];
    let best = -Infinity;
    for (const c of all) {
      if (c.score > best) {
        best = c.score;
        rise.push(c);
      } else below.push(c);
    }
    const ink = inkFor.get(vendor);
    return {
      vendor,
      label: makerLabel(all.map((c) => c.point), vendor),
      ink: ink ?? DIM_INK,
      named: ink !== undefined,
      all,
      rise,
      below,
    };
  });

  // neutral makers first, coloured ones last — draw order is paint order
  return curves.sort((a, b) => Number(a.named) - Number(b.named));
}

/**
 * A maker's ink follows the MAKER, never their position in the ranking.
 *
 * Handing out the inks in rank order looked fine until you pinned one: the
 * pinned maker took the first ink and shoved every other maker along by one,
 * so Anthropic turned amber and Google turned blue while their lines had not
 * moved a pixel. Repainting the survivors when the cast changes is the thing
 * a reader cannot defend against -- they have already learnt the colours.
 *
 * So each maker asks for a slot derived from its own name, and only the ones
 * that collide are placed in the gaps, in a fixed order. Pinning a sixth maker
 * now recolours at most the one it collides with.
 */
export function assignInks(vendors: readonly string[]): Map<string, string> {
  const slots: (string | null)[] = MAKER_INKS.map(() => null);
  const spilled: string[] = [];
  // Sorted, not in the order they arrived: when two makers want the same slot,
  // whichever of them was ranked higher would otherwise win it, and the loser
  // would change colour the moment the ranking moved.
  const picked = vendors.slice(0, MAKER_INKS.length).slice().sort();
  for (const vendor of picked) {
    const want = hashVendor(vendor) % MAKER_INKS.length;
    if (slots[want] === null) slots[want] = vendor;
    else spilled.push(vendor);
  }
  for (const vendor of spilled) {
    const free = slots.indexOf(null);
    if (free < 0) break;
    slots[free] = vendor;
  }
  const out = new Map<string, string>();
  slots.forEach((vendor, i) => {
    if (vendor) out.set(vendor, MAKER_INKS[i]!);
  });
  return out;
}

/** A small stable string hash. Only has to be the same every time. */
function hashVendor(v: string): number {
  let h = 2166136261;
  for (let i = 0; i < v.length; i++) {
    h ^= v.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

/**
 * The cheapest model that clears a score, across everything plotted.
 *
 * The sentence over the chart is the one thing a reader takes away without
 * studying it, so it states a fact anyone can check against the dots rather
 * than a ranking only this code knows how to reproduce.
 */
export function cheapestAbove(curves: MakerCurve[], score: number): CurvePoint | null {
  let best: CurvePoint | null = null;
  for (const c of curves) {
    for (const p of c.all) {
      if (p.score < score) continue;
      if (!best || p.cost < best.cost) best = p;
    }
  }
  return best;
}

/**
 * What a task costs, written for a person.
 *
 * A short question on a cheap model costs five hundred-thousandths of a
 * dollar, and the first version of this printed that as `$5.0e-5`. Nobody
 * reads an axis in scientific notation, so anything under a cent is written
 * in cents -- `0.005c` -- which is the unit people already think in at that
 * size. A dollar sign stays on everything a cent or more.
 */
export function taskMoney(v: number): string {
  if (v === 0) return "free";
  if (v >= 100) return `$${Math.round(v)}`;
  if (v >= 10) return `$${v.toFixed(1)}`;
  if (v >= 0.01) return `$${v.toFixed(2)}`;
  const c = v * 100;
  const digits = c >= 0.1 ? 1 : c >= 0.01 ? 2 : 3;
  // Trailing zeros make 0.50 and 0.5 look like different numbers on the same
  // ruler, so they go.
  return `${c.toFixed(digits).replace(TRAILING_ZEROS, "")}¢`;
}

/** Strips a trailing `.0`, `.50` and so on from a fixed-point string. */
const TRAILING_ZEROS = /\.?0+$/;

/**
 * One unit for a whole ruler, chosen from what that ruler spans.
 *
 * `taskMoney` picks its unit per value, which is right for a tooltip and
 * wrong for an axis: the agent-task ruler came out reading
 * `0.5c  $0.01  $0.02`, switching units between two neighbouring ticks. A
 * reader comparing tick to tick should never have to convert.
 *
 * Under a dime the whole axis is in cents, above it the whole axis is in
 * dollars -- and never in exponents either way.
 */
export function taskTicks(max: number): (v: number) => string {
  const cents = max < 0.1;
  return (v) => {
    if (v === 0) return "free";
    if (!cents) {
      // Dollars all the way down, since this ruler is in dollars: delegating
      // to taskMoney here put a cents tick back on a dollar axis.
      if (v >= 100) return `$${Math.round(v)}`;
      if (v >= 10) return `$${v.toFixed(1)}`;
      if (v >= 0.01) return `$${v.toFixed(2)}`;
      return `$${v.toFixed(5).replace(TRAILING_ZEROS, "")}`;
    }
    const c = v * 100;
    const digits = c >= 10 ? 0 : c >= 1 ? 1 : c >= 0.1 ? 1 : c >= 0.01 ? 2 : 3;
    return `${c.toFixed(digits).replace(TRAILING_ZEROS, "")}\u00a2`;
  };
}
