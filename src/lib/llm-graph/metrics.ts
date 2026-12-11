// ---------------------------------------------------------------------------
// What the y-axis can be.
//
// "Intelligence" is not one number and pretending otherwise is how a graph
// lies. OpenRouter republishes two independent families of score, and they
// disagree on purpose because they measure different things:
//
//   Artificial Analysis  one blended index plus eight subject indices, all on
//                        a 0-100 scale, from a fixed battery of exams
//   Design Arena         head-to-head Elo, humans picking the better answer,
//                        split by what was asked for — a website, a game, a
//                        chart, an SVG, a spreadsheet
//
// A model can top the exam board and lose every design pairing. So the axis is
// a CHOICE, named precisely, with its source and its coverage printed next to
// it — and switching it is a first-class control on the page, not a buried
// setting. What is never allowed: blending two families into one "score", or
// plotting a model on a metric it has no number for.
//
// Coverage is the honest catch. The AA index covers 89 of the 363 models and
// the arena covers 122, so whichever axis is picked, most of OpenRouter is
// unplotted — and the page says how many, by name, rather than letting a thin
// cloud imply the field is small.
// ---------------------------------------------------------------------------

import type { ArenaPlacing } from "./types";

/** The raw `benchmarks.artificial_analysis` object, as OpenRouter sends it. */
export type AaBlock = Record<string, number | null | undefined> | null | undefined;

export interface Metric {
  id: string;
  /** Axis title. Says what it is AND who measured it. */
  label: string;
  /** For a chip, where there is no room for the full label. */
  short: string;
  /** One line: what a high number actually means. */
  hint: string;
  /** Who publishes it. Printed on the axis so the number is traceable. */
  source: "Artificial Analysis" | "Design Arena";
  /** What the number is in — shown on the axis and in the tooltip. */
  unit: "index" | "elo";
  /** Pull this metric out of one model's published benchmarks. */
  read(aa: AaBlock, arenas: ArenaPlacing[]): number | undefined;
}

/** An AA index, read straight through. Absent and null both mean "no number". */
function aaIndex(key: string) {
  return (aa: AaBlock): number | undefined => {
    const v = aa?.[key];
    return typeof v === "number" && Number.isFinite(v) ? v : undefined;
  };
}

/**
 * The mean Elo across one arena's categories.
 *
 * A mean is a judgement, so it is labelled as one ("mean across categories")
 * rather than presented as a single rating. It is still the right default: a
 * model's placing swings by 150 Elo between writing a website and writing an
 * SVG, and picking one category as "the" score would hide that. The per-
 * category placings all travel on the point, and the model sheet lists them,
 * so the mean is a starting point and never the only thing on offer.
 */
function arenaMean(arena: string) {
  return (_aa: AaBlock, arenas: ArenaPlacing[]): number | undefined => {
    const hits = arenas.filter((a) => a.arena === arena && Number.isFinite(a.elo));
    if (!hits.length) return undefined;
    return Math.round(hits.reduce((n, a) => n + a.elo, 0) / hits.length);
  };
}

/**
 * Every axis on offer, in the order the picker shows them.
 *
 * The first entry is the default, and it is the AA intelligence index because
 * that is the one number the question "cost vs intelligence" is actually
 * asking for.
 */
export const METRICS: Metric[] = [
  {
    id: "intelligence",
    label: "Intelligence index — Artificial Analysis",
    short: "Intelligence",
    hint: "One blended score out of 100 over AA's whole exam battery — reasoning, maths, code, knowledge",
    source: "Artificial Analysis",
    unit: "index",
    read: aaIndex("intelligence_index"),
  },
  {
    id: "engineering",
    label: "Engineering index — Artificial Analysis",
    short: "Engineering",
    hint: "Technical and engineering problems, scored out of 100",
    source: "Artificial Analysis",
    unit: "index",
    read: aaIndex("engineering_index"),
  },
  {
    id: "arena-models",
    label: "Design Arena Elo — one-shot, mean across categories",
    short: "Design Elo",
    hint: "Humans picking the better answer, asked for websites, games, charts, SVG and 3D",
    source: "Design Arena",
    unit: "elo",
    read: arenaMean("models"),
  },
  {
    id: "arena-agents",
    label: "Design Arena Elo — agentic, mean across categories",
    short: "Agent Elo",
    hint: "The same contest over multi-step work: full-stack apps, mobile apps, spreadsheets, PDFs",
    source: "Design Arena",
    unit: "elo",
    read: arenaMean("agents"),
  },
  {
    id: "strategy",
    label: "Strategy & ops index — Artificial Analysis",
    short: "Strategy",
    hint: "Planning, operations and business judgement, scored out of 100",
    source: "Artificial Analysis",
    unit: "index",
    read: aaIndex("strategy_and_ops_index"),
  },
  {
    id: "finance",
    label: "Finance & accounting index — Artificial Analysis",
    short: "Finance",
    hint: "Accounting, modelling and financial reasoning, scored out of 100",
    source: "Artificial Analysis",
    unit: "index",
    read: aaIndex("finance_and_accounting_index"),
  },
  {
    id: "legal",
    label: "Legal index — Artificial Analysis",
    short: "Legal",
    hint: "Legal reading and reasoning, scored out of 100",
    source: "Artificial Analysis",
    unit: "index",
    read: aaIndex("legal_index"),
  },
  {
    id: "economics",
    label: "Economics index — Artificial Analysis",
    short: "Economics",
    hint: "Economic reasoning, scored out of 100",
    source: "Artificial Analysis",
    unit: "index",
    read: aaIndex("economics_index"),
  },
  {
    id: "healthcare",
    label: "Healthcare & medical index — Artificial Analysis",
    short: "Healthcare",
    hint: "Clinical and medical questions, scored out of 100",
    source: "Artificial Analysis",
    unit: "index",
    read: aaIndex("healthcare_and_medical_index"),
  },
  {
    id: "cyber",
    label: "Cyber index — Artificial Analysis",
    short: "Cyber",
    hint: "Security and offensive/defensive cyber tasks, scored out of 100",
    source: "Artificial Analysis",
    unit: "index",
    read: aaIndex("cyber_index"),
  },
  {
    id: "multilingual",
    label: "Multilingual index — Artificial Analysis",
    short: "Multilingual",
    hint: "How well it holds up outside English, scored out of 100",
    source: "Artificial Analysis",
    unit: "index",
    read: aaIndex("multilingual_index"),
  },
  {
    id: "openness",
    label: "Openness index — Artificial Analysis",
    short: "Openness",
    hint: "How open the model is — weights, licence and what you are allowed to do with it",
    source: "Artificial Analysis",
    unit: "index",
    read: aaIndex("openness_index"),
  },
];

export const DEFAULT_METRIC = METRICS[0].id;

export function metricOf(id: string | null | undefined): Metric {
  return METRICS.find((m) => m.id === id) ?? METRICS[0];
}

/** Every metric's number for one model, with the absent ones left out. */
export function readMetrics(aa: AaBlock, arenas: ArenaPlacing[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const m of METRICS) {
    const v = m.read(aa, arenas);
    if (v !== undefined) out[m.id] = v;
  }
  return out;
}
