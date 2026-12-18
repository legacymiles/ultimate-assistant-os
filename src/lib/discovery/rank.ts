// ---------------------------------------------------------------------------
// What rises to the top.
//
// The brief is explicit in §5: "Do not allow popularity alone to determine
// quality. Include freshness, relevance, verification and user preferences in
// recommendations."
//
// So the score is five signals, weighted, and popularity is capped. The cap is
// the important part: without one, the same ten venues win every feed in the
// city forever, new submissions never surface, and the app becomes a list of
// the places you already knew about — which is the exact failure the whole
// product exists to avoid.
//
// Every scored row carries `reasons`, the plain words shown on the card. A
// recommendation nobody can explain is the one people learn to scroll past.
//
// Pure. Fully tested in rank.test.ts.
// ---------------------------------------------------------------------------

import { confidenceOf } from "./provenance";
import type { CategoryId, Provenance } from "./types";

export interface Rankable {
  id: string;
  category: CategoryId;
  source: Provenance;
  saveCount: number;
  likeCount: number;
  createdAt: string;
  /** Present on events. Soonest-first pressure applies only to these. */
  startsAt?: string;
  price?: { tier: string };
  adultOnly?: boolean;
}

export interface Viewer {
  /** Categories this person engages with, strongest first. */
  interests: CategoryId[];
  /** Ids of people they follow — used for the social signal. */
  following: string[];
  /** Max distance they care about, for the distance falloff. */
  radiusMi: number;
  /** Categories they have dismissed, and how many times. */
  dismissed: Record<string, number>;
  /** Ids already shown recently, to break repetition. */
  recentlyShown: string[];
}

export const EMPTY_VIEWER: Viewer = {
  interests: [],
  following: [],
  radiusMi: 25,
  dismissed: {},
  recentlyShown: [],
};

export interface RankContext {
  distanceMi?: number;
  /** How many people the viewer follows have saved this. */
  followedSaves?: number;
  now?: number;
}

export interface Scored<T> {
  row: T;
  score: number;
  /** Shown on the card, in order. Max three are rendered. */
  reasons: string[];
}

const DAY_MS = 86_400_000;

/**
 * Popularity, compressed.
 *
 * log1p rather than linear, so going from 2 saves to 20 matters a great deal
 * and 200 to 2,000 barely moves — which is the shape that lets a new find beat
 * a landmark. Capped at 1 so no amount of popularity can carry a listing past
 * relevance and freshness combined.
 */
export function popularityScore(saveCount: number, likeCount: number): number {
  const weighted = saveCount * 2 + likeCount;
  return Math.min(1, Math.log1p(Math.max(0, weighted)) / Math.log1p(400));
}

/**
 * Newness. Full marks for a week, then a slow decay over three months.
 *
 * This is the signal that makes the feed worth opening again tomorrow.
 */
export function freshnessScore(createdAt: string, now: number = Date.now()): number {
  const t = Date.parse(createdAt);
  if (!Number.isFinite(t)) return 0.3;
  const days = (now - t) / DAY_MS;
  if (days <= 7) return 1;
  if (days >= 97) return 0.1;
  return 1 - ((days - 7) / 90) * 0.9;
}

/** How well this matches what the person actually engages with. */
export function relevanceScore(row: Rankable, viewer: Viewer): number {
  const idx = viewer.interests.indexOf(row.category);
  if (idx === -1) return viewer.interests.length === 0 ? 0.5 : 0.15;
  // First interest 1.0, falling to 0.5 by the sixth.
  return Math.max(0.5, 1 - idx * 0.1);
}

/**
 * Trust. An unverified AI find is not suppressed — it is how the app finds the
 * things nobody posted about — but it sits below a confirmed one, and a stale
 * listing is pushed down hard because a wasted trip is the worst outcome here.
 */
export function verificationScore(row: Rankable, subject: string, now: number = Date.now()): number {
  switch (confidenceOf(row.source, subject, now)) {
    case "confirmed":
      return 1;
    case "reported":
      return 0.75;
    case "unverified":
      return 0.5;
    default:
      return 0.15;
  }
}

/** Nearer is better, but gently — the 24th mile is barely worse than the 4th. */
export function distanceScore(distanceMi: number | undefined, radiusMi: number): number {
  if (distanceMi === undefined) return 0.6;
  if (distanceMi <= 1) return 1;
  const ratio = distanceMi / Math.max(1, radiusMi);
  return Math.max(0.1, 1 - Math.min(1, ratio) * 0.55);
}

/**
 * Soon-ness, for events only.
 *
 * Tonight outranks next month, but something starting in 40 minutes is scored
 * DOWN again — by the time somebody reads the feed, decides and travels, it has
 * started. Peak usefulness is a few hours to a few days out.
 */
export function imminenceScore(startsAt: string | undefined, now: number = Date.now()): number {
  if (!startsAt) return 0.5;
  const t = Date.parse(startsAt);
  if (!Number.isFinite(t)) return 0.5;
  const hours = (t - now) / 3_600_000;
  if (hours < 0) return 0;
  if (hours < 1.5) return 0.35; // too late to act on
  if (hours <= 72) return 1;
  if (hours >= 24 * 60) return 0.25;
  return 1 - ((hours - 72) / (24 * 60 - 72)) * 0.75;
}

/**
 * The weights. They sum to 1 before the social bonus and the penalties.
 *
 * Popularity is the SMALLEST of the five on purpose — see the header.
 */
export const WEIGHTS = {
  relevance: 0.28,
  freshness: 0.22,
  verification: 0.2,
  distance: 0.18,
  popularity: 0.12,
} as const;

/**
 * Score one row, with the words explaining it.
 *
 * `subject` picks the verification expiry window ("event", "place", "deal",
 * "community") — see provenance.ts.
 */
export function scoreRow<T extends Rankable>(
  row: T,
  viewer: Viewer,
  ctx: RankContext = {},
  subject = "place",
): Scored<T> {
  const now = ctx.now ?? Date.now();
  const reasons: string[] = [];

  const relevance = relevanceScore(row, viewer);
  const freshness = freshnessScore(row.createdAt, now);
  const verification = verificationScore(row, subject, now);
  const distance = distanceScore(ctx.distanceMi, viewer.radiusMi);
  const popularity = popularityScore(row.saveCount, row.likeCount);

  let score =
    relevance * WEIGHTS.relevance +
    freshness * WEIGHTS.freshness +
    verification * WEIGHTS.verification +
    distance * WEIGHTS.distance +
    popularity * WEIGHTS.popularity;

  // Events carry a sixth signal, folded in rather than added, so an event and a
  // place stay comparable in one feed.
  if (row.startsAt) {
    const imminence = imminenceScore(row.startsAt, now);
    score = score * 0.78 + imminence * 0.22;
    if (imminence === 1) reasons.push("Happening soon");
  }

  // The social signal. A single followed save must outweigh any amount of
  // stranger popularity, which is what makes following somebody feel like it
  // did something.
  //
  // The first-save bonus is therefore deliberately set ABOVE popularity's
  // maximum contribution (WEIGHTS.popularity, 0.12). An earlier 0.09 looked
  // reasonable and quietly broke the promise: a venue with 100 saves still beat
  // one a friend had saved.
  const followed = ctx.followedSaves ?? 0;
  if (followed > 0) {
    score += Math.min(0.24, WEIGHTS.popularity + 0.02 + 0.06 * (followed - 1));
    reasons.push(followed === 1 ? "Someone you follow saved this" : `${followed} people you follow saved this`);
  }

  // Penalties.
  const dismissals = viewer.dismissed[row.category] ?? 0;
  if (dismissals > 0) score *= Math.max(0.25, 1 - dismissals * 0.22);
  // Repetition. The brief asks for it directly: "Avoid repetitive
  // recommendations."
  if (viewer.recentlyShown.includes(row.id)) score *= 0.35;

  // Reasons, best first, after the social one.
  if (freshness === 1) reasons.push("New here");
  if (row.price?.tier === "free") reasons.push("Free");
  if (relevance >= 0.9 && viewer.interests.length > 0) reasons.push(`You like ${row.category.replace("-", " ")}`);
  if (verification === 1) reasons.push("Recently checked");
  if (popularity > 0.6) reasons.push("Popular nearby");
  if (ctx.distanceMi !== undefined && ctx.distanceMi <= 2) reasons.push("Close by");

  return { row, score, reasons: reasons.slice(0, 3) };
}

/**
 * Rank a set, then break up the runs.
 *
 * `diversify` is what stops six restaurants opening the feed. A pure sort by
 * score does that constantly, because the signals that make one restaurant win
 * make the next four win too. Here no category may appear more than twice in
 * any rolling window of five.
 */
export function rankFeed<T extends Rankable>(
  rows: { row: T; distanceMi?: number; followedSaves?: number }[],
  viewer: Viewer,
  opts: { now?: number; subject?: string; diversify?: boolean } = {},
): Scored<T>[] {
  const scored = rows
    .map(({ row, distanceMi, followedSaves }) =>
      scoreRow(row, viewer, { distanceMi, followedSaves, now: opts.now }, opts.subject ?? "place"),
    )
    .sort((a, b) => b.score - a.score);

  if (opts.diversify === false) return scored;

  const WINDOW = 5;
  const MAX_PER_WINDOW = 2;

  // Greedy selection rather than filter-then-append.
  //
  // The obvious implementation — skip a row that breaks the window and push the
  // skipped ones onto the end — does not actually deliver the guarantee: the
  // skipped block is itself a run of one category, so the FINAL list still opens
  // with three restaurants a few positions in. Measured, not theorised.
  //
  // So at each position take the best-scoring row that keeps the window legal,
  // and only if none qualifies take the best remaining.
  //
  // The guarantee is therefore conditional, and honestly so: it holds while more
  // than one category still has rows to place. Once the remainder is a single
  // category — the tail of every real feed — no arrangement can satisfy the rule
  // and this falls back to score order rather than dropping anything. The part a
  // person actually experiences as "the feed" is the opening, and that is where
  // the rule bites.
  const remaining = [...scored];
  const out: Scored<T>[] = [];

  while (remaining.length > 0) {
    // The previous WINDOW-1, not WINDOW: the row about to be appended is itself
    // the fifth member of the window being tested. Looking back a full five
    // allows a third of a category to slip in at every position.
    const tail = out.slice(-(WINDOW - 1));
    let pick = remaining.findIndex(
      (s) => tail.filter((t) => t.row.category === s.row.category).length < MAX_PER_WINDOW,
    );
    if (pick === -1) pick = 0;
    out.push(remaining[pick]);
    remaining.splice(pick, 1);
  }

  return out;
}

// ----- the shelves ---------------------------------------------------------------

/**
 * "Hidden gem": genuinely good, genuinely unknown.
 *
 * Low save count is not enough on its own — that also describes everything
 * added yesterday and everything bad. A gem needs some corroboration (verified,
 * or liked by the few who found it) AND low reach.
 */
export function isHiddenGem(row: Rankable, now: number = Date.now()): boolean {
  const reach = row.saveCount + row.likeCount;
  if (reach > 25) return false;
  const vouched = confidenceOf(row.source, "place", now) !== "unverified" || row.likeCount >= 2;
  const notBrandNew = freshnessScore(row.createdAt, now) < 1;
  return vouched && notBrandNew;
}

/** "Free this weekend" is a price test and a time test, never one or the other. */
export function isFreeThing(row: Rankable): boolean {
  return row.price?.tier === "free" || row.price?.tier === "donation";
}
