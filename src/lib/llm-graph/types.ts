// ---------------------------------------------------------------------------
// Cost vs intelligence — the shape of one model on the graph.
//
// The board (`src/lib/ai-rankings`) is CURATED: the owner types a rating, a
// benchmark gets read once a day, a record survives until it is edited. This
// file is the opposite half and deliberately so — it is READ-THROUGH. Nothing
// here is stored, nothing is rated by hand, and the graph is whatever
// OpenRouter is serving the moment the page opens. That is what "auto updated"
// has to mean for a field where four models ship in a week: a stored copy is a
// copy that is already wrong.
//
// So the two halves answer different questions and neither replaces the other:
//
//   the board   "which of these is actually good, and why do I think so"
//   the graph   "what exists right now, what does it cost, how smart is it"
//
// Everything on a point traces to one field of OpenRouter's /models response.
// No value here is invented, averaged or filled in — a model with no benchmark
// has `metrics` without that key and is not plotted, rather than plotted at a
// guessed height. That rule is the whole reason the graph can be trusted to
// rank a model you have never heard of.
// ---------------------------------------------------------------------------

/**
 * What the model costs YOU, as the graph colours it.
 *
 * Two values, not three, because this axis exists to answer one question at a
 * glance — can I run this for nothing? A "cheap" tier would be a third colour
 * carrying a judgement ($0.05/M is cheap for whom?) that the price axis
 * already states precisely.
 */
export type Tier = "free" | "paid";

/**
 * Which listing of a model this is.
 *
 * OpenRouter publishes the same weights several times at different prices, and
 * the distinction matters on a price axis: `anthropic/claude-fable-5.2` and
 * `anthropic/claude-fable-5.2:batch` are one model at $16/M and $8/M. Keeping
 * them as separate points is correct — they are separate things to buy — but
 * 92 batch listings double the cloud, so the UI hides them by default and says
 * so rather than silently dropping them.
 */
export type Variant = "standard" | "free" | "batch" | "other";

/** An arena placing, straight off `benchmarks.design_arena`. */
export interface ArenaPlacing {
  /** `models` (one-shot) or `agents` (multi-turn, tool-using). */
  arena: string;
  /** `website`, `gamedev`, `dataviz`, `svg`, `fullstack`… */
  category: string;
  elo: number;
  winRate: number | null;
  rank: number | null;
}

export interface LlmPoint {
  /** The OpenRouter id — `anthropic/claude-fable-5.2`. Unique, so it is the key. */
  id: string;
  /** `Anthropic: Claude Fable 5.2`, as OpenRouter writes it. */
  name: string;
  /** The id's first segment — what the "by maker" grouping reads. */
  vendor: string;

  // ----- price, per million tokens -----------------------------------------
  /** $/M input tokens. */
  priceIn: number;
  /** $/M output tokens. */
  priceOut: number;
  /**
   * $/M at the blend the x-axis plots. Real traffic is mostly input — long
   * prompts, short answers — so a straight average of in and out flatters
   * models that charge little to read and a fortune to write. See
   * `OUTPUT_SHARE` in `normalize.ts` for the ratio and why it is stated
   * rather than hidden.
   */
  blended: number;

  // ----- the facts a dot is clicked for ------------------------------------
  /**
   * Every published index and Elo this model has, keyed by metric id (see
   * `metrics.ts`). A metric the model has no number for is ABSENT, never 0 —
   * `0` is a real score meaning "got nothing right", and conflating the two
   * would plant the worst models and the unmeasured ones in the same place.
   */
  metrics: Record<string, number>;
  tier: Tier;
  variant: Variant;
  /** Whether the weights are published — the graph draws this as a ring. */
  openWeights: boolean;
  /** Tokens the top provider will take, which is the number you can rely on. */
  context: number;
  /** Max tokens it will write back, where OpenRouter states one. */
  maxOutput: number | null;
  /** ISO date this listing appeared on OpenRouter — the owner's "released on". */
  listedAt: string;
  /** Days since `listedAt`, so "just dropped" needs no clock in the renderer. */
  ageDays: number;
  /** What it can read: `text`, `image`, `file`, `audio`. */
  inputs: string[];
  /** Whether it thinks before answering, and whether that can be switched off. */
  reasoning: "always" | "optional" | "no";
  /** Whether the top provider filters prompts. */
  moderated: boolean;
  /** Training cutoff, where OpenRouter states one. */
  cutoff: string | null;
  /** Its Hugging Face repo, for an open model. */
  huggingFace: string | null;
  /** Arena placings, strongest first. */
  arenas: ArenaPlacing[];
  /** OpenRouter's own one-liner, trimmed. Their words, not ours. */
  blurb: string;
  /** Its page on OpenRouter. */
  url: string;
}

/** What the API hands the browser. */
export interface GraphPayload {
  points: LlmPoint[];
  /** When this was read from OpenRouter, ISO. */
  readAt: string;
  /** Models OpenRouter listed, before this file's filtering. */
  listed: number;
  /** Why anything was dropped, so the page can account for the difference. */
  skipped: { notText: number; router: number };
  /** Set when the read failed and these points are a stale or empty stand-in. */
  stale?: string;
}
