// ---------------------------------------------------------------------------
// What the bench is for.
//
// Collecting features is easy and nearly useless on its own, because the
// mistake is never "I forgot a feature" — it is combining two that cannot both
// be true. A drawdown ceiling and a loss-doubling sizer will both be in the
// spec, both be implemented, and one of them will silently lose, in live
// trading, on a Tuesday.
//
// So conflicts are detected on TAGS rather than on hand-listed pairs. A rule
// written once catches every feature added later that carries the same tag,
// which is the only version of this that survives the list growing.
//
// A conflict is not a refusal. It is printed into the build prompt, in words,
// next to the features that caused it, so whoever builds from it has to
// decide on purpose instead of discovering it later.
// ---------------------------------------------------------------------------

import type { Feature } from "./types";

export interface ConflictRule {
  id: string;
  /**
   * The HAZARD side: the tag on the feature that breaks the rule. Order
   * matters — see `detectConflicts` for why putting the guarantee here instead
   * produces a warning every time something is drafted alongside its own fix.
   */
  a: string;
  /** The CLAIM side: the tag on the feature that asserts the rule. */
  b: string;
  /** Said in plain language, because the point is to be understood. */
  why: string;
  /** What to do about it — there is almost always a reconciling move. */
  resolve: string;
}

export const CONFLICT_RULES: ConflictRule[] = [
  {
    id: "martingale-vs-ceiling",
    a: "Martingale",
    b: "Drawdown Control",
    why:
      "A sizer that grows after a loss and a hard drawdown ceiling cannot both govern. The sizer's "
      + "whole mechanism is spending more of the account precisely when the ceiling is closest, so one "
      + "of the two is going to be overruled — and it will be whichever one is checked second.",
    resolve:
      "Fund the addition out of profit the trailing stop has already secured, not out of the loss. "
      + "Then size only grows when the ceiling has moved away, and both rules can be true at once.",
  },
  {
    id: "grid-vs-worst-case",
    a: "Grid",
    b: "Known Worst Case",
    why:
      "A ladder with no stop has no statable worst case. The rule that every position must know what it "
      + "costs when it is wrong is not satisfiable by a basket whose loss is bounded only by the account.",
    resolve:
      "Give the basket a single stop at the weighted-average entry, expressed in account currency. The "
      + "grid keeps its mechanic and acquires a number.",
  },
  {
    id: "hedging-vs-fifo",
    a: "Hedging",
    b: "FIFO Safe",
    why:
      "These are opposite account requirements, not two settings. Holding both sides at once is "
      + "impossible under FIFO closure rules, so a bot claiming both will do neither correctly.",
    resolve:
      "Pick the account the bot is actually for and delete the other branch. A runtime check at startup "
      + "that stands down in words is the honest version.",
  },
  {
    id: "virtual-stop-vs-restart",
    a: "Virtual Stop",
    b: "Restart Safe",
    why:
      "A stop held only in the EA's own memory is not there when the terminal is closed, the VPS "
      + "reboots or the chart is removed. A bot that claims to survive a restart and hides its stops is "
      + "unprotected in exactly the window it promised to cover.",
    resolve:
      "Keep the virtual stop for normal operation and write a real server-side backstop further out, so "
      + "the broker holds a worst case even when nothing is running.",
  },
  {
    id: "scalper-vs-news",
    a: "Spread Sensitive",
    b: "News",
    why:
      "An edge of a few points and a release that widens the spread by more than that are the same "
      + "event seen twice. Trading the release with a spread-sensitive entry does not reduce the edge, "
      + "it reverses its sign.",
    resolve:
      "Use the calendar as a stand-down filter rather than a trigger, and gate every entry on a measured "
      + "live spread.",
  },
  {
    // Hazard first: the manual step is what breaks the always-on claim.
    id: "always-on-vs-manual",
    a: "Manual Confirmation",
    b: "Always-On",
    why:
      "A bot designed to run unattended cannot have a step that waits for a human. The wait will happen "
      + "at 3am and the setup will be gone by morning.",
    resolve:
      "Demote the confirmation to a logged warning, or make the condition it was guarding a hard rule "
      + "the EA can evaluate itself.",
  },
];

export interface DetectedConflict {
  rule: ConflictRule;
  /** The drafted features that break the rule — hazard carriers, unreconciled. */
  left: Feature[];
  /** The drafted features that assert it. */
  right: Feature[];
}

const norm = (s: string) => s.trim().toLowerCase();

function has(f: Feature, tag: string): boolean {
  const t = norm(tag);
  return f.tags.some((x) => norm(x) === t);
}

/**
 * Every contradiction present in this set of features.
 *
 * A rule fires when something in the draft CLAIMS the guarantee and something
 * else in the draft breaks it. "Breaks it" means carrying the hazard tag
 * WITHOUT the guarantee, which is the asymmetry that makes this usable:
 *
 *   Virtual Stop with Real Backstop carries both "Virtual Stop" and "Restart
 *   Safe", because the real backstop is precisely what reconciles them. Draft
 *   it next to Restart-Safe Book Scan and nothing is wrong — but a naive
 *   virtual stop, carrying the hazard and not the guarantee, is a genuine
 *   contradiction with either of them.
 *
 * Treating the two sides symmetrically warns in the first case too, and a
 * warning that fires when nothing is wrong trains you to ignore all of them.
 */
export function detectConflicts(features: Feature[]): DetectedConflict[] {
  const out: DetectedConflict[] = [];
  for (const rule of CONFLICT_RULES) {
    const offenders = features.filter((f) => has(f, rule.a) && !has(f, rule.b));
    if (offenders.length === 0) continue;
    const claimants = features.filter((f) => has(f, rule.b));
    if (claimants.length === 0) continue;
    out.push({ rule, left: offenders, right: claimants });
  }
  return out;
}
