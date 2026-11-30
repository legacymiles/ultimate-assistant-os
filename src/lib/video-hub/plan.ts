// ---------------------------------------------------------------------------
// The Content Planner, over the drafts Personas Studio already keeps.
//
// A planned video IS a persona's Draft, so a video planned here is on that
// persona's own calendar, goes out through the same posting queue, and its
// result comes back to the same place. This file adds what one board across
// every channel needs: the six statuses the owner asked for, duplicate
// protection, and slot suggestions.
// ---------------------------------------------------------------------------

import { newDraft, nextBestSlot } from "@/lib/social-personas/studio";
import { localDay } from "@/lib/social-personas/logic";
import type { Board, Draft, Persona, Stage } from "@/lib/social-personas/types";
import type { HubIdea, Recipe } from "./types";

export type PlanStatus = "idea" | "planned" | "production" | "ready" | "scheduled" | "published";

export const PLAN_STATUSES: { id: PlanStatus; label: string; stages: Stage[] }[] = [
  { id: "idea", label: "Idea", stages: ["idea"] },
  { id: "planned", label: "Planned", stages: ["script"] },
  { id: "production", label: "In Production", stages: ["film", "edit"] },
  { id: "ready", label: "Ready", stages: ["ready"] },
  { id: "scheduled", label: "Scheduled", stages: ["scheduled"] },
  { id: "published", label: "Published", stages: ["posted"] },
];

export const planStatusOf = (d: Pick<Draft, "stage">): PlanStatus => PLAN_STATUSES.find((s) => s.stages.includes(d.stage))?.id ?? "idea";
export const planStatusLabel = (s: PlanStatus): string => PLAN_STATUSES.find((x) => x.id === s)!.label;
export const stageFor = (s: PlanStatus): Stage => PLAN_STATUSES.find((x) => x.id === s)!.stages[0];

export interface PlanEntry {
  persona: Persona;
  draft: Draft;
  status: PlanStatus;
}

export function planEntries(board: Board, channelId?: string | null): PlanEntry[] {
  return board.personas
    .filter((p) => !channelId || p.id === channelId)
    .flatMap((persona) => persona.drafts.map((draft) => ({ persona, draft, status: planStatusOf(draft) })))
    .sort((a, b) => (a.draft.scheduledAt ?? "9").localeCompare(b.draft.scheduledAt ?? "9") || b.draft.updatedAt.localeCompare(a.draft.updatedAt));
}

/** What's on one local day, earliest first. */
export function entriesOn(entries: PlanEntry[], day: string): PlanEntry[] {
  return entries.filter((e) => e.draft.scheduledAt && localDay(new Date(e.draft.scheduledAt)) === day);
}

/** The six weeks (Sunday first) a month view draws, as local YYYY-MM-DD. */
export function monthGrid(year: number, month: number): string[] {
  const first = new Date(year, month, 1);
  const start = new Date(year, month, 1 - first.getDay());
  return Array.from({ length: 42 }, (_, i) => localDay(new Date(start.getFullYear(), start.getMonth(), start.getDate() + i)));
}

export function weekFrom(d: Date, days = 7): string[] {
  return Array.from({ length: days }, (_, i) => localDay(new Date(d.getFullYear(), d.getMonth(), d.getDate() + i)));
}

/** The same clock time on another day; `hour` when it had no time yet. */
export function atDay(day: string, from: string | null, hour = 18): string {
  const [y, m, d] = day.split("-").map(Number);
  const t = from ? new Date(from) : null;
  return new Date(y, m - 1, d, t ? t.getHours() : hour, t ? t.getMinutes() : 0, 0, 0).toISOString();
}

// --- duplicates ----------------------------------------------------------------

export interface Duplicate {
  /** "block" never schedules; "warn" is the owner's call. */
  level: "block" | "warn";
  text: string;
  draftId: string;
  personaId: string;
}

const norm = (t: string) => t.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
const committed = (d: Draft) => Boolean(d.scheduledAt) || d.stage === "scheduled" || d.stage === "posted" || d.results.some((r) => r.status !== "failed");

/**
 * Would scheduling this draft put the same video out twice?
 *
 * The same file (or the same library video) already committed to an account
 * this draft also goes to is refused outright. The same video on a different
 * channel, or a twin title on this one, is a warning: cross-posting on purpose
 * is normal, doing it by accident is not.
 */
export function duplicatesOf(board: Board, personaId: string, draft: Draft): Duplicate[] {
  const out: Duplicate[] = [];
  for (const p of board.personas) {
    for (const d of p.drafts) {
      if (d.id === draft.id || !committed(d)) continue;
      const sameVideo = Boolean((draft.videoId && d.videoId === draft.videoId) || (draft.media && d.media && d.media.key === draft.media.key));
      const shared = d.accountIds.filter((a) => draft.accountIds.includes(a));
      const title = d.title || "Untitled";
      const where = d.stage === "posted" ? "already published" : "already scheduled";
      if (sameVideo && p.id === personaId && (shared.length || !draft.accountIds.length || !d.accountIds.length)) {
        out.push({ level: "block", text: `This video is ${where} on ${p.name} as "${title}".`, draftId: d.id, personaId: p.id });
      } else if (sameVideo) {
        out.push({ level: "warn", text: `The same video is ${where} on ${p.name}.`, draftId: d.id, personaId: p.id });
      } else if (p.id === personaId && norm(title) && norm(title) === norm(draft.title)) {
        out.push({ level: "warn", text: `${p.name} has another video called "${title}" ${where}.`, draftId: d.id, personaId: p.id });
      }
    }
  }
  return out;
}

export type ScheduleCheck = { ok: true; warnings: string[] } | { ok: false; error: string };

export function checkSchedule(board: Board, personaId: string, draft: Draft, at: string, now = Date.now()): ScheduleCheck {
  const t = Date.parse(at);
  if (!Number.isFinite(t)) return { ok: false, error: "That isn't a date and time." };
  if (t < now - 60_000) return { ok: false, error: "That time has already passed. Pick a later one." };
  if (draft.stage === "posted") return { ok: false, error: "It's already published." };
  const dups = duplicatesOf(board, personaId, draft);
  const block = dups.find((d) => d.level === "block");
  if (block) return { ok: false, error: block.text };
  const p = board.personas.find((x) => x.id === personaId);
  const near = p?.drafts.find((d) => d.id !== draft.id && d.scheduledAt && d.stage !== "posted" && Math.abs(Date.parse(d.scheduledAt) - t) < 45 * 60_000);
  return { ok: true, warnings: [...dups.map((d) => d.text), ...(near ? [`"${near.title || "Untitled"}" goes out within 45 minutes of this on the same channel.`] : [])] };
}

// --- from ideas ------------------------------------------------------------------

/** An approved idea as a planned video on its channel. */
export function draftFromHubIdea(idea: HubIdea, persona: Persona, status: PlanStatus = "planned"): Draft {
  return newDraft({
    title: idea.title,
    hook: idea.hook,
    caption: idea.caption || idea.hook,
    hashtags: idea.hashtags,
    outline: idea.beats.length ? idea.beats : [idea.story],
    notes: [idea.story, idea.why ? `Why it should work: ${idea.why}` : ""].filter(Boolean).join("\n\n"),
    stage: stageFor(status),
    accountIds: persona.accounts.map((a) => a.id),
    hubIdeaId: idea.id,
    recipe: idea.recipe,
  });
}

/** The prompt the command deck opens with for an idea or a planned video. */
export function deckPrompt(x: { title: string; story?: string; notes?: string; hook?: string; beats?: string[] }): string {
  const story = x.story || x.notes?.split("\n\nWhy it should work")[0] || "";
  return [x.title, x.hook ? `Hook: ${x.hook}` : "", story, x.beats?.length ? `Beats: ${x.beats.join(" / ")}` : ""].filter(Boolean).join("\n");
}

// --- recommendations ---------------------------------------------------------------

export interface SlotSuggestion {
  personaId: string;
  draftId: string;
  at: string;
  why: string;
}

/**
 * Times for the videos that don't have one, a channel at a time, each from
 * that channel's own best hours, each slot taken before the next is chosen.
 */
export function suggestSchedule(board: Board, opts: { channelId?: string | null; perDay?: number; limit?: number; now?: Date } = {}): SlotSuggestion[] {
  const { channelId, limit = 14, now = new Date() } = opts;
  const out: SlotSuggestion[] = [];
  for (const p of board.personas) {
    if (channelId && p.id !== channelId) continue;
    let sim: Persona = p;
    const open = p.drafts
      .filter((d) => !d.scheduledAt && (d.stage === "ready" || d.stage === "edit" || d.stage === "film" || d.stage === "script"))
      .sort((a, b) => readiness(b) - readiness(a));
    for (const d of open) {
      if (out.length >= limit) return out;
      // Something still being made is not offered a slot it can't reach.
      const lead = d.stage === "ready" ? 20 : d.stage === "script" ? 48 * 60 : 24 * 60;
      const at = nextBestSlot(sim, now, lead);
      sim = { ...sim, drafts: sim.drafts.map((x) => (x.id === d.id ? { ...x, scheduledAt: at } : x)) };
      const dated = p.posts.filter((x) => x.postedAt).length;
      out.push({ personaId: p.id, draftId: d.id, at, why: dated >= 4 ? "from when this channel's own posts did best" : "a common short-video peak; not enough posts yet to know this channel's own" });
    }
  }
  return out;
}

const readiness = (d: Draft) => ({ idea: 0, script: 1, film: 2, edit: 3, ready: 4, scheduled: 5, posted: 6 })[d.stage];

export const emptyRecipe = (): Recipe => ({ skills: [] });
