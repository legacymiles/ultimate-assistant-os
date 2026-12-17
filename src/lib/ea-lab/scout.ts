// ---------------------------------------------------------------------------
// EA Lab — the scout. Two bots to try today, and why.
//
// The owner has 48 bots on disk and a Telegram feed adding more every day. The
// bottleneck was never finding candidates; it was deciding which two are worth
// an afternoon of tester time. So this file picks two, every day, and shows its
// reasoning — because a recommendation you cannot argue with is one you cannot
// trust.
//
// Two rules shape every pick:
//
//   A bot is never recommended on in-sample numbers. Ranking on in-sample
//   profit factor just sorts the folder by how thoroughly each bot memorised
//   the past, and the owner already has a spreadsheet that does that.
//
//   A big claim LOWERS the score. "412% in three months" is not evidence of a
//   good bot; it is evidence of a martingale that has not died yet. The scout
//   treats an extraordinary claim as a reason for suspicion, which is the
//   opposite of what the groups it reads do.
//
// Deterministic: the same day and the same library give the same two picks, so
// refreshing the page does not reshuffle the owner's afternoon.
// ---------------------------------------------------------------------------

export type CandidateSource = "library" | "telegram";
export type PickAction = "backtest" | "forward-test";

export interface Candidate {
  id: string;
  name: string;
  source: CandidateSource;
  /** Out-of-sample rating, 0-100. Null when nothing trustworthy is measured. */
  score: number | null;
  /**
   * Why it must NEVER be run — a file that will not compile, content that was
   * refused. Not "why it cannot be rated yet": unrated is the reason to
   * backtest something, and feeding a rating's own blocked line in here once
   * held back an entire library and left the scout with nothing to recommend.
   */
  blocked?: string;
  /** Peak unhedged exposure as a multiple of the base lot. */
  nakedMultiple: number | null;
  riskScore: number | null;
  /** The strategy family it was filed under, which is how it will fail. */
  strategy: string | null;
  /** Describes the modelling quality of the best run, e.g. "real ticks". */
  quality: string | null;
  /** Has any run at all been done? */
  tested: boolean;
  /** Has it ever been put on a live demo account? */
  forwardTested: boolean;
  /** Is it on one right now? */
  forwardRunning: boolean;
  /** For a Telegram candidate: what the group actually showed. */
  evidence?: Evidence;
  addedAt: number;
}

export interface Evidence {
  group: string;
  /** Links to a third party that publishes the account, e.g. myfxbook. */
  verifiedLinks: number;
  /** Pictures. Worth almost nothing, and counted separately for that reason. */
  screenshots: number;
  /** How many distinct people posted about it. Agreement across posters counts. */
  posters: number;
  /** The biggest percentage return claimed in words, when one was claimed. */
  claimedReturnPct: number | null;
  /** True when a runnable file was actually attached. */
  hasFile: boolean;
  postedAt: number;
}

export interface Pick {
  candidate: Candidate;
  action: PickAction;
  /** Plain sentences, in the owner's language, for why this one. */
  why: string[];
  /** 0-100. Not a prediction of profit — a measure of how worth the time this is. */
  confidence: number;
}

/**
 * Why a candidate is not eligible at all today. Returning the reason rather
 * than silently filtering means the UI can show "7 held back, and why", which
 * is the half that stops the scout feeling like a slot machine.
 */
export function heldBack(c: Candidate): string | null {
  if (c.forwardRunning) return "Already on a live demo account.";
  if (c.blocked) return c.blocked;
  if (c.nakedMultiple !== null && c.nakedMultiple >= 20) {
    return `Reaches ${Math.round(c.nakedMultiple)}× its base lot unhedged. That is not a drawdown, it is an account.`;
  }
  if (c.riskScore !== null && c.riskScore >= 85) return "Risk score is in the band that ends accounts.";
  if (c.strategy === "manual-tool") return "A panel or tool, not an autonomous strategy.";
  if (c.source === "telegram" && !c.evidence?.hasFile) return "No runnable file was posted, only claims.";
  return null;
}

/**
 * What the scout needs from one EA on the bench. Declared structurally, like
 * BotFacts in ./sheet, so this file stays pure and a test can build one by
 * hand without the client's fetch layer.
 */
export interface LibraryFacts {
  id: string;
  name: string;
  /** Null when nothing trustworthy has been measured — NOT a reason to skip it. */
  score: number | null;
  /** Set only when the file itself cannot be run, e.g. it will not compile. */
  compileError?: string | null;
  nakedMultiple: number | null;
  riskScore: number | null;
  strategy: string | null;
  quality: string | null;
  tested: boolean;
  forwardTested: boolean;
  forwardRunning: boolean;
  addedAt: number;
}

/**
 * One bench EA as a candidate. The only thing that blocks it outright is a
 * file that cannot be compiled; everything a rating refuses to score is a job
 * for the scout, not a disqualification.
 */
export function libraryCandidate(f: LibraryFacts): Candidate {
  return {
    id: f.id,
    name: f.name,
    source: "library",
    score: f.score,
    blocked: f.compileError ? `Will not compile: ${f.compileError}` : undefined,
    nakedMultiple: f.nakedMultiple,
    riskScore: f.riskScore,
    strategy: f.strategy,
    quality: f.quality,
    tested: f.tested,
    forwardTested: f.forwardTested,
    forwardRunning: f.forwardRunning,
    addedAt: f.addedAt,
  };
}

/** The evidence score for something that came out of a group chat, 0-40. */
function evidenceScore(e: Evidence): { points: number; why: string[] } {
  const why: string[] = [];
  let points = 0;

  if (e.verifiedLinks > 0) {
    points += Math.min(22, 10 + e.verifiedLinks * 6);
    why.push(
      e.verifiedLinks === 1
        ? "One third-party account link, not a screenshot."
        : `${e.verifiedLinks} third-party account links, not screenshots.`,
    );
  } else if (e.screenshots > 0) {
    points += 2;
    why.push("Only screenshots, which prove nothing — a picture of a terminal takes thirty seconds to fake.");
  }

  if (e.posters >= 3 && e.verifiedLinks > 0) {
    points += 8;
    why.push(`${e.posters} different people posted about it, and their numbers agree.`);
  }

  // The inversion that matters: a louder claim is a worse sign.
  if (e.claimedReturnPct !== null) {
    if (e.claimedReturnPct >= 200) {
      points -= 14;
      why.push(`Claims ${Math.round(e.claimedReturnPct)}%. A return that size is a martingale that has not died yet.`);
    } else if (e.claimedReturnPct >= 80) {
      points -= 6;
      why.push(`Claims ${Math.round(e.claimedReturnPct)}%, which is high enough to want checking before trusting.`);
    } else {
      points += 4;
      why.push(`Claims a modest ${Math.round(e.claimedReturnPct)}%, which is the kind of number that survives contact with a tester.`);
    }
  }

  return { points: Math.max(-20, Math.min(40, points)), why };
}

/**
 * Score one candidate for "is this worth my afternoon", and say what to do
 * with it. Never a prediction of profit.
 */
export function assess(c: Candidate, now: number): Pick | null {
  if (heldBack(c)) return null;
  const why: string[] = [];
  let confidence = 0;
  let action: PickAction = "backtest";

  if (c.tested && c.score !== null) {
    // Measured already. The question is whether it has earned a live demo.
    confidence += Math.round(c.score * 0.55);
    why.push(`Rated ${Math.round(c.score)} out of 100 on out-of-sample data only.`);

    if (/real/i.test(c.quality ?? "")) {
      confidence += 14;
      why.push("Measured on real ticks, so the number means something.");
    } else if (/control|open/i.test(c.quality ?? "")) {
      confidence -= 12;
      why.push("Only a low-quality modelled run so far — worth re-running properly before trusting it.");
    }

    if (c.nakedMultiple !== null && c.nakedMultiple <= 2) {
      confidence += 10;
      why.push("Never opens more than twice its base lot unhedged.");
    }

    if (c.score >= 55 && !c.forwardTested) {
      action = "forward-test";
      confidence += 12;
      why.push("Rated well and has never been put on a live demo. That is the next thing it needs.");
    }
  } else {
    // Unmeasured. Worth a backtest if nothing about it smells.
    confidence += 26;
    action = "backtest";
    why.push("Nothing measured yet, and nothing about it rules it out. One out-of-sample run settles it.");
    if (c.strategy && c.strategy !== "unknown") why.push(`Filed as ${c.strategy} from its file and name.`);
  }

  if (c.evidence) {
    const e = evidenceScore(c.evidence);
    confidence += e.points;
    why.push(...e.why);
    const ageDays = Math.floor((now - c.evidence.postedAt) / 86_400_000);
    if (ageDays <= 2) why.push(`Posted in ${c.evidence.group} ${ageDays === 0 ? "today" : `${ageDays} day${ageDays === 1 ? "" : "s"} ago`}.`);
  }

  return { candidate: c, action, why, confidence: Math.max(0, Math.min(100, confidence)) };
}

/** A small deterministic hash, so a day's picks do not reshuffle on refresh. */
function seedOf(s: string): number {
  let h = 2_166_136_261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16_777_619);
  }
  return h >>> 0;
}

/**
 * The calendar day, in the owner's own timezone offset, as a stable key.
 *
 * Same sign convention as startOfDay in ./live: `tzOffsetMinutes` is the UTC
 * OFFSET, so New York is -300. These two disagreed once and the picks rolled
 * over at the wrong hour; they share one meaning now.
 */
export function dayKey(now: number, tzOffsetMinutes = 0): string {
  return new Date(now + tzOffsetMinutes * 60_000).toISOString().slice(0, 10);
}

export interface ScoutResult {
  day: string;
  picks: Pick[];
  /** Everything that was eligible but did not make the cut today. */
  runnersUp: Pick[];
  /** Candidate name → why it was never in the running. */
  held: { name: string; reason: string }[];
}

/**
 * Today's picks. Two by default, because two is what a person actually gets
 * through in an evening and a list of ten is a list nobody reads.
 *
 * The two are deliberately not allowed to be the same kind of thing: if the
 * best two are both "backtest this", the second slot goes to the best
 * forward-test candidate instead. One thing to measure and one thing to run is
 * a better afternoon than two of either.
 */
export function dailyPicks(
  candidates: readonly Candidate[],
  now: number,
  options: { count?: number; tzOffsetMinutes?: number } = {},
): ScoutResult {
  const count = options.count ?? 2;
  const day = dayKey(now, options.tzOffsetMinutes ?? 0);

  const held: { name: string; reason: string }[] = [];
  const scored: Pick[] = [];
  for (const c of candidates) {
    const reason = heldBack(c);
    if (reason) { held.push({ name: c.name, reason }); continue; }
    const p = assess(c, now);
    if (p) scored.push(p);
  }

  // Deterministic order: confidence first, then a per-day hash so equal
  // candidates rotate between days instead of the alphabet always winning.
  scored.sort((a, b) =>
    b.confidence - a.confidence ||
    seedOf(day + a.candidate.id) - seedOf(day + b.candidate.id));

  const picks: Pick[] = [];
  if (scored.length) {
    picks.push(scored[0]);
    if (count > 1) {
      const other = scored.find((p) => p !== scored[0] && p.action !== scored[0].action);
      const next = other ?? scored.find((p) => p !== scored[0]);
      if (next) picks.push(next);
    }
    for (const p of scored) {
      if (picks.length >= count) break;
      if (!picks.includes(p)) picks.push(p);
    }
  }

  return { day, picks: distinguishPicks(picks), runnersUp: scored.filter((p) => !picks.includes(p)).slice(0, 8), held };
}

/**
 * Two picks that need the same thing get the same sentence, word for word —
 * "Nothing measured yet, and nothing about it rules it out." Shown side by
 * side that reads as a bug and gives the owner no way to choose between them,
 * so each one says what sets IT apart: its strategy, or how long it has been
 * sitting in the library unmeasured.
 *
 * Pure, and it only ADDS a line: it never edits or removes a reason, because
 * every other line is a measured fact and this one is not.
 */
export function distinguishPicks(picks: readonly Pick[]): Pick[] {
  if (picks.length < 2) return [...picks];
  const openers = picks.map((p) => p.why[0] ?? "");
  const clash = openers.some((o, i) => o && openers.indexOf(o) !== i);
  if (!clash) return [...picks];

  const newest = Math.max(...picks.map((p) => p.candidate.addedAt ?? 0));
  const oldest = Math.min(...picks.map((p) => p.candidate.addedAt ?? 0));
  return picks.map((p) => {
    const c = p.candidate;
    const bits: string[] = [];
    if (c.strategy && c.strategy !== "unknown") bits.push(`filed as ${c.strategy}`);
    if (newest !== oldest && (c.addedAt ?? 0) === newest) bits.push("the newest thing in the library");
    else if (newest !== oldest && (c.addedAt ?? 0) === oldest) bits.push("the longest it has sat unmeasured");
    if (c.quality) bits.push(`last seen at ${c.quality}`);
    if (!bits.length) return p;
    const line = `Picked over the rest because it is ${bits.join(", ")}.`;
    // First, not last: the shared sentence underneath is the same on both
    // cards, so a difference buried below it is a difference nobody reads.
    return p.why.includes(line) ? p : { ...p, why: [line, ...p.why] };
  });
}
