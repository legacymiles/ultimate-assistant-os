// ---------------------------------------------------------------------------
// Expert Advisor World — the shapes.
//
// This is a vault with an argument in it. A folder of .mq4 files records what
// you own; this records what you LEARNED, which is the only thing that
// compounds toward a better bot. So every shape here carries two fields a file
// listing cannot: where it came from, and how it fails.
//
// The four things kept:
//   Bot      — an EA you have, built, bought or pulled apart.
//   Feature  — one mechanic worth stealing, with the code that does it.
//   Strategy — a family of bots, filed by how it dies rather than what it reads.
//   Idea     — something not built yet, with the stage it has reached.
//
// And one thing assembled: the Draft. Features, bots and ideas can be pulled
// into it, and it compiles to a single build prompt. That is the point of the
// collection — a feature nobody can assemble is a feature nobody kept.
// ---------------------------------------------------------------------------

import type { FeatureCategory, FeatureRisk, Proven } from "./categories";

export type Platform = "mt4" | "mt5" | "ctrader" | "python" | "other";

export const PLATFORM_LABEL: Record<Platform, string> = {
  mt4: "MT4",
  mt5: "MT5",
  ctrader: "cTrader",
  python: "Python",
  other: "Other",
};

/**
 * Strategy families, kept deliberately identical to EA Lab's taxonomy
 * (src/lib/ea-lab/types.ts) so a bot tested there and a bot filed here are
 * filed the same way. They are grouped by HOW THEY FAIL, because that is the
 * only classification that changes a decision: a martingale grid and a
 * fixed-stop breakout both read an RSI and have nothing else in common.
 */
export type StrategyId =
  | "trend"
  | "mean-reversion"
  | "grid"
  | "martingale"
  | "hedge-recovery"
  | "scalper"
  | "news"
  | "arbitrage"
  | "manual-tool"
  | "unknown";

/** The language a block of code is in — decides how it is coloured. */
export type Lang = "mql4" | "mql5" | "python" | "text";

/** Where a bot has got to. Not a quality judgement; a position in the pipeline. */
export type BotStatus = "live" | "testing" | "rebuilding" | "shelved" | "reference";

export const BOT_STATUS_LABEL: Record<BotStatus, string> = {
  live: "Live",
  testing: "Testing",
  rebuilding: "Rebuilding",
  shelved: "Shelved",
  reference: "Reference",
};

/**
 * One file of source. The text is kept, not the binary: an .ex4 is 90KB of
 * machine code that tells you nothing when you open it, and the whole value
 * of keeping source is being able to read it. The compiled file stays on disk
 * and `binaryPath` on the bot says where.
 */
export interface SourceFile {
  id: string;
  /** Filename as it is on disk, e.g. "HeartbeatFVG_v3.mq4". */
  name: string;
  lang: Lang;
  code: string;
  /** What changed in this version, in one line. */
  note: string;
  updatedAt: number;
}

export interface Bot {
  id: string;
  name: string;
  platform: Platform;
  strategy: StrategyId;
  status: BotStatus;
  /** Bought, built here, decompiled, handed over, found in a forum. */
  origin: string;
  /** What it does, in plain words. */
  how: string;
  /** How it dies. Required by convention: a bot with no stated failure mode
   *  has not been understood yet, and the field says so when left empty. */
  weakness: string;
  /** Account and broker conditions it cannot run without. */
  requires: string;
  /** Measured results, verbatim and with their conditions attached. */
  measured: string;
  /** Path or download link for the compiled file this vault does not store. */
  binaryPath: string;
  tags: string[];
  sources: SourceFile[];
  /** Features that were taken OUT of this bot. */
  featureIds: string[];
  notes: string;
  addedAt: number;

  /** Starred by the owner. Kept apart from the rating on purpose: a bot can be
   *  a favourite because it is worth studying, not because it is any good. */
  favorite?: boolean;
  /**
   * The owner's own verdict, 1-5. OPTIONAL, and that matters: "unrated" and
   * "rated 1" are opposite statements, so an unrated bot shows empty dots and
   * sorts below every rated one rather than above them.
   */
  rating?: number;

  // --- the decision data -------------------------------------------------
  // Everything below is filled by Intake and is what the tables actually sort
  // and colour on. All optional: a bot nobody has measured is an ordinary
  // state, and the UI says "unmeasured" rather than printing a zero, because a
  // zero drawdown and an unknown drawdown are opposite facts.

  /** Measured numbers, from a MetaTrader tester report. */
  metrics?: BotMetrics;
  /** 0-100 from reading the SOURCE — an inspection. */
  sourceRisk?: number;
  /** 0-100 from the exposure detector on real trades — a measurement. */
  measuredRisk?: number;
  /** What the source inspection found wrong, each with its weight. */
  tells?: { label: string; why: string; weight: number }[];
  indicators?: string[];
  inputCount?: number;
}

/**
 * What a tester report said, kept with the conditions that produced it.
 *
 * `modelQuality` and `symbol` ride along deliberately: a profit factor from a
 * 25%-quality run and one from real ticks are not the same kind of fact, and a
 * table that sorts them together is lying.
 */
export interface BotMetrics {
  netProfit?: number;
  profitFactor?: number;
  winRatePct?: number;
  trades?: number;
  /** Peak-to-trough on equity, as a percent. The number people decide on. */
  maxDrawdownPct?: number;
  /** Longest stretch, in days, spent below a previous equity peak. */
  maxDrawdownDays?: number;
  recoveryFactor?: number;
  expectedPayoff?: number;
  maxConsecutiveLosses?: number;
  largestLoss?: number;
  /** Peak UNHEDGED volume — what a hedged book can actually lose. */
  maxNakedLots?: number;
  maxNakedMultiple?: number;
  progression?: "constant" | "scaling" | "martingale";
  symbol?: string;
  period?: string;
  modelQuality?: string;
  testedAt?: number;
}

/**
 * Whether a feature arrives as code or as a written spec.
 *
 * Both are real. A spec is what you hand a build agent; code is what you hand
 * a compiler. The list shows which, because reaching for the wrong one wastes
 * an afternoon.
 */
export type FeatureKind = "code" | "spec";

export interface Feature {
  id: string;
  title: string;
  /** The short overview. One or two lines — this is what the row shows. */
  summary: string;
  kind: FeatureKind;
  lang: Lang;
  /** The code that does it. Empty on a spec-only feature. */
  code: string;
  /** The long written spec, when there is one. */
  spec: string;
  /** Which EA this was taken out of, with its licence if it has one. */
  takenFrom: string;
  tags: string[];
  /** Which part of a bot this is. Drives the colour it wears everywhere. */
  category: FeatureCategory;
  /** 1–5. How much this is worth lifting into another EA. */
  rating: number;
  /** 1–5. How much work adopting it is. Rating alone sells a 5-day feature. */
  complexity: number;
  /** How dangerous ADOPTING it is — separate from how good it is, on purpose. */
  risk: FeatureRisk;
  /** Whether it has been run, as opposed to admired. */
  proven: Proven;
  addedAt: number;
}

export type IdeaStage = "raw" | "worth-testing" | "specced" | "built" | "rejected";

export const IDEA_STAGE_LABEL: Record<IdeaStage, string> = {
  raw: "Raw",
  "worth-testing": "Worth testing",
  specced: "Specced",
  built: "Built",
  rejected: "Rejected",
};

export interface Idea {
  id: string;
  title: string;
  body: string;
  stage: IdeaStage;
  tags: string[];
  addedAt: number;
}

/**
 * The bench. What is currently being assembled into one bot.
 *
 * Kept in the store rather than in component state on purpose: a draft that
 * evaporates on reload is a scratchpad, and the whole claim of this surface is
 * that the thing you are building survives being left alone for a week.
 */
export interface Draft {
  goal: string;
  featureIds: string[];
  botIds: string[];
  ideaIds: string[];
}

export interface EaWorldStore {
  bots: Bot[];
  features: Feature[];
  ideas: Idea[];
  draft: Draft;
  /** Seed ids the owner has deleted, so a seed stays deleted across reloads. */
  hiddenSeeds: string[];
}

export const emptyDraft = (): Draft => ({ goal: "", featureIds: [], botIds: [], ideaIds: [] });

export const emptyStore = (): EaWorldStore => ({
  bots: [],
  features: [],
  ideas: [],
  draft: emptyDraft(),
  hiddenSeeds: [],
});
