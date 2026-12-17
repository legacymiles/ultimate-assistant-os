// ---------------------------------------------------------------------------
// Content pillars and series.
//
// A pillar is what a channel keeps coming back to, with a SHARE of its posting
// it is meant to hold. Without that share a pillar is just a tag; with it the
// calendar can say "you have written nine jokes and no proof" — which is the
// thing a person actually needs told, and the thing they cannot see by looking
// at a list of drafts.
//
// Pure. No React, no board, no clock of its own: every function that cares
// about time takes `now`, so a test can be a Tuesday in March.
//
// Shares are whole percent and are kept summing to 100. They are NOT a promise
// about any one week — a week of five posts cannot honour 4 pillars at 25%
// exactly — so balance is measured over a window of days, never per post.
// ---------------------------------------------------------------------------

// The shapes live in types.ts with Persona and Draft, because that is the file
// every other module already imports the vocabulary from. Re-exported here so
// a caller that wants the rules and the shapes gets both from one import.
import type { Cadence, Draft, Pillar, Series } from "./types";

export type { Cadence, Pillar, Series } from "./types";

export const CADENCE_PER_WEEK: Record<Cadence, number> = {
  weekly: 1,
  "twice-weekly": 2,
  monthly: 0.25,
};

/** How many of a series are due across a window. Rounded down: a half post is none. */
export function seriesQuota(series: Series, days: number): number {
  return Math.floor((CADENCE_PER_WEEK[series.cadence] ?? 0) * (days / 7));
}

/**
 * Shares, fixed so they sum to 100 — without quietly inventing a number the
 * owner did not choose.
 *
 *  - all zero (a fresh set) → split evenly, remainder to the first ones
 *  - otherwise → scaled proportionally, and the rounding remainder lands on the
 *    LARGEST pillar, because that is the one where a point either way is least
 *    noticeable.
 *
 * An empty list stays empty. A pillar with a negative share is treated as zero
 * rather than rejected, because a slider that went below zero is not worth an
 * error the owner has to clear.
 */
export function normalizeShares(pillars: Pillar[]): Pillar[] {
  if (!pillars.length) return [];
  const clean = pillars.map((p) => ({ ...p, share: Number.isFinite(p.share) ? Math.max(0, Math.round(p.share)) : 0 }));
  const total = clean.reduce((n, p) => n + p.share, 0);

  if (total === 0) {
    const each = Math.floor(100 / clean.length);
    const left = 100 - each * clean.length;
    return clean.map((p, i) => ({ ...p, share: each + (i < left ? 1 : 0) }));
  }

  const scaled = clean.map((p) => ({ ...p, share: Math.round((p.share / total) * 100) }));
  const drift = 100 - scaled.reduce((n, p) => n + p.share, 0);
  if (drift !== 0) {
    let biggest = 0;
    for (let i = 1; i < scaled.length; i += 1) if (scaled[i].share > scaled[biggest].share) biggest = i;
    scaled[biggest] = { ...scaled[biggest], share: Math.max(0, scaled[biggest].share + drift) };
  }
  return scaled;
}

export interface PillarRow {
  pillar: Pillar;
  /** Posts in the window filed under it. */
  planned: number;
  /** What that is as a share of the window, whole percent. 0 when nothing is planned. */
  actualShare: number;
  /** How many posts its share asks for across this window, rounded to the nearest whole post. */
  target: number;
  /** target − planned. Positive means starved. */
  gap: number;
  starved: boolean;
}

export interface Balance {
  rows: PillarRow[];
  /** Posts in the window that carry no pillar at all. */
  unfiled: number;
  total: number;
  /** The pillar to write next, or null when nothing is starved. */
  next: Pillar | null;
  /** One line a person can read without a chart. */
  reading: string;
}

const dayOf = (iso: string) => iso.slice(0, 10);

/**
 * How a window of days is actually balanced against the shares.
 *
 * The window is counted from `from` for `days`, by the draft's own scheduled
 * day. A draft with no date is not in any window — it is on the tray, not the
 * calendar — so it is counted nowhere, not as "today".
 */
export function pillarBalance(
  pillars: Pillar[],
  drafts: Draft[],
  opts: { from: string; days: number },
): Balance {
  const shares = normalizeShares(pillars);
  const last = dayOf(new Date(Date.parse(`${opts.from}T00:00:00`) + (opts.days - 1) * 86_400_000).toISOString());
  const inWindow = drafts.filter((d) => {
    if (!d.scheduledAt) return false;
    const day = dayOf(d.scheduledAt);
    return day >= opts.from && day <= last;
  });

  const total = inWindow.length;
  const counted = new Map<string, number>();
  for (const d of inWindow) {
    const id = d.pillarId;
    if (id && shares.some((p) => p.id === id)) counted.set(id, (counted.get(id) ?? 0) + 1);
  }
  const unfiled = total - [...counted.values()].reduce((n, x) => n + x, 0);

  const rows: PillarRow[] = shares.map((pillar) => {
    const planned = counted.get(pillar.id) ?? 0;
    const target = Math.round((pillar.share / 100) * total);
    return {
      pillar,
      planned,
      actualShare: total ? Math.round((planned / total) * 100) : 0,
      target,
      gap: target - planned,
      starved: target - planned > 0,
    };
  });

  // Worst first, and a tie keeps the owner's own pillar order so the read-out
  // does not reshuffle between two equally starved pillars.
  const worst = [...rows].sort((a, b) => b.gap - a.gap || shares.indexOf(a.pillar) - shares.indexOf(b.pillar));
  const next = worst[0]?.starved ? worst[0].pillar : null;

  return { rows, unfiled, total, next, reading: reading({ rows, worst, total, unfiled, pillars: shares }) };
}

function reading(x: { rows: PillarRow[]; worst: PillarRow[]; total: number; unfiled: number; pillars: Pillar[] }): string {
  if (!x.pillars.length) return "No pillars yet — everything is one undifferentiated pile.";
  if (!x.total) return "Nothing planned in this stretch yet.";
  const starved = x.worst.filter((r) => r.starved);
  const empty = starved.filter((r) => r.planned === 0);
  const parts: string[] = [];
  if (empty.length) parts.push(`Nothing at all for ${names(empty.map((r) => r.pillar.name))}.`);
  else if (starved.length) parts.push(`Light on ${names(starved.slice(0, 2).map((r) => r.pillar.name))}.`);
  else parts.push("Balanced across every pillar.");
  if (x.unfiled) parts.push(`${x.unfiled} post${x.unfiled === 1 ? "" : "s"} filed under no pillar.`);
  return parts.join(" ");
}

function names(list: string[]): string {
  if (list.length <= 1) return list[0] ?? "";
  return `${list.slice(0, -1).join(", ")} and ${list[list.length - 1]}`;
}

/**
 * The order to write the next `count` posts in, so a batch comes out balanced.
 *
 * Greedy and deterministic: each pick goes to whoever is furthest behind once
 * the picks already made are counted, so asking for 7 across 4 pillars gives
 * 2/2/2/1 rather than 7 of the loudest. With no pillars it returns nulls, which
 * is how "plan a week" still works for a channel that has never set any up.
 */
export function writingOrder(pillars: Pillar[], balance: Balance, count: number): Array<Pillar | null> {
  const shares = normalizeShares(pillars);
  if (!shares.length || count <= 0) return Array.from({ length: Math.max(0, count) }, () => null);

  const planned = new Map(balance.rows.map((r) => [r.pillar.id, r.planned]));
  const totalAfter = balance.total + count;
  const out: Array<Pillar | null> = [];

  for (let i = 0; i < count; i += 1) {
    let pick = shares[0];
    let worstGap = -Infinity;
    for (const p of shares) {
      const have = planned.get(p.id) ?? 0;
      const gap = (p.share / 100) * totalAfter - have;
      if (gap > worstGap) {
        worstGap = gap;
        pick = p;
      }
    }
    planned.set(pick.id, (planned.get(pick.id) ?? 0) + 1);
    out.push(pick);
  }
  return out;
}

/**
 * Four pillars that fit any channel, as a starting point.
 *
 * Deliberately generic: this is a SHAPE to edit, not a claim about the owner's
 * business. Naming them after a niche we only half know is how a studio starts
 * lying to its owner about who they are.
 */
export function starterPillars(): Pillar[] {
  return normalizeShares([
    { id: "p_teach", name: "Teach", why: "The thing you know that they do not. Earns the follow.", share: 30 },
    { id: "p_prove", name: "Prove", why: "Results, work in progress, receipts. Earns the trust.", share: 25 },
    { id: "p_entertain", name: "Entertain", why: "The reason they stay subscribed between the useful ones.", share: 30 },
    { id: "p_invite", name: "Invite", why: "The ask — come, buy, book, reply. Rare on purpose.", share: 15 },
  ]);
}
