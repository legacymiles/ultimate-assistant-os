// ---------------------------------------------------------------------------
// Plan a whole stretch in one pass.
//
// "Plan my next 14 posts" — balanced across pillars, spread over the persona's
// own best hours, and every one of them an UNAPPROVED idea. A batch plan puts
// posts on the calendar; it never schedules one.
//
// That distinction is load-bearing and it is enforced by the data, not by a
// promise: publishing is driven by Job rows (src/lib/social-personas/queue.ts),
// which only `pushSchedule` creates. A draft carrying `scheduledAt` with no job
// is a plan. Nothing in the tick can publish it. The tests below assert the
// stage and the empty results; the absence of jobs is structural.
//
// Slotting is NOT reimplemented here. `nextBestSlot` already knows the
// persona's proven hours, the 18/12/20 fallback before there is data, the lead
// time and the two-hour collision rule — so each pick is one call against a
// working copy that grows as the batch is laid down. One slotting rule, in one
// place, already tested.
//
// Pure: `now` is passed in, and the words are passed in too. This module
// decides WHEN and WHICH PILLAR; a model (or the owner) decides what it says.
// ---------------------------------------------------------------------------

import { pillarBalance, writingOrder, type Pillar } from "./pillars";
import { newDraft, nextBestSlot } from "./studio";
import type { Draft, Persona } from "./types";

/** What a writer hands back for one slot. Every field optional: a stub is honest. */
export interface WrittenPost {
  title?: string;
  hook?: string;
  caption?: string;
  outline?: string[];
}

export interface PlanOptions {
  count: number;
  now?: Date;
  /** Written posts, in order. Short or absent → the rest land as clearly-marked stubs. */
  written?: WrittenPost[];
  /** Days the balance is measured over. The window the owner is looking at. */
  windowDays?: number;
}

export interface PlanResult {
  drafts: Draft[];
  /** One line for the owner: how many, over how long, and how it was balanced. */
  reading: string;
}

const MAX_BATCH = 60;

/**
 * A stub title that cannot be mistaken for written copy.
 *
 * The alternative — inventing a plausible title from the pillar name — is worse
 * than an obvious placeholder: it reads as finished work and ships as filler.
 */
function stub(pillar: Pillar | null, n: number): WrittenPost {
  return { title: pillar ? `${pillar.name} — post ${n} (not written yet)` : `Post ${n} (not written yet)` };
}

export function planBatch(persona: Persona, opts: PlanOptions): PlanResult {
  const count = Math.max(0, Math.min(MAX_BATCH, Math.floor(opts.count)));
  if (!count) return { drafts: [], reading: "Nothing to plan." };

  const now = opts.now ?? new Date();
  const pillars: Pillar[] = persona.pillars ?? [];
  const windowDays = opts.windowDays ?? 14;
  const from = localDayOf(now);

  const balance = pillarBalance(pillars, persona.drafts, { from, days: windowDays });
  const order = writingOrder(pillars, balance, count);

  // The working copy is what makes each slot avoid the last: nextBestSlot reads
  // `drafts` for what is taken, so a batch must grow the list as it goes.
  let working: Persona = persona;
  const drafts: Draft[] = [];

  for (let i = 0; i < count; i += 1) {
    const pillar = order[i] ?? null;
    const words = opts.written?.[i] ?? stub(pillar, i + 1);
    const at = nextBestSlot(working, now);
    const draft = newDraft({
      title: words.title ?? stub(pillar, i + 1).title,
      hook: words.hook ?? "",
      caption: words.caption ?? "",
      outline: words.outline ?? [],
      // An idea, never ready, never scheduled: the owner approves each one.
      stage: "idea",
      scheduledAt: at,
      accountIds: [],
      results: [],
      ...(pillar ? { pillarId: pillar.id } : {}),
    });
    drafts.push(draft);
    working = { ...working, drafts: [draft, ...working.drafts] };
  }

  return { drafts, reading: readingFor(drafts, pillars, opts.written?.length ?? 0) };
}

function readingFor(drafts: Draft[], pillars: Pillar[], writtenCount: number): string {
  const days = new Set(drafts.map((d) => (d.scheduledAt ?? "").slice(0, 10))).size;
  const parts = [`${drafts.length} post${drafts.length === 1 ? "" : "s"} planned across ${days} day${days === 1 ? "" : "s"}.`];

  if (pillars.length) {
    const counts = new Map<string, number>();
    for (const d of drafts) if (d.pillarId) counts.set(d.pillarId, (counts.get(d.pillarId) ?? 0) + 1);
    const spread = pillars
      .filter((p) => counts.get(p.id))
      .map((p) => `${counts.get(p.id)} ${p.name}`)
      .join(", ");
    if (spread) parts.push(`${spread}.`);
  }

  const stubs = Math.max(0, drafts.length - writtenCount);
  if (stubs) parts.push(`${stubs} still need${stubs === 1 ? "s" : ""} writing.`);
  parts.push("None of them are scheduled — approve each one to post it.");
  return parts.join(" ");
}

/** The local calendar day, which is what the owner's week is drawn in. */
function localDayOf(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
