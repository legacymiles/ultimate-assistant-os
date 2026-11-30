// ---------------------------------------------------------------------------
// Idea timers and the idea queue. Pure: the tick, the page and the tests all
// decide "is this channel due?" and "is this idea a repeat?" the same way.
// ---------------------------------------------------------------------------

import { clashes, cleanRecipe } from "./registry";
import type { ChannelConfig, ChannelProfile, HubIdea, HubIdeaStatus, ImportedItem, ItemId, Recipe } from "./types";
import { EVERY_HOURS } from "./types";

const HOUR = 3_600_000;
/** A run that never reported back is considered dead after this long. */
export const RUN_LOCK_MS = 6 * 60_000;
/** Decided ideas kept so the generator knows what was already pitched. */
export const KEEP_DECIDED = 160;

export function defaultChannel(id: string, profile: ChannelProfile, now = Date.now()): ChannelConfig {
  return {
    id,
    on: true,
    everyHours: 24,
    count: 3,
    maxWaiting: 9,
    characters: "",
    postingStyle: "",
    defaults: { skills: [] },
    profile,
    lastRunAt: null,
    // The first batch is due straight away: an empty queue is the one state
    // a brand-new channel should never be left in.
    nextRunAt: new Date(now).toISOString(),
    lastError: null,
    lockedAt: null,
  };
}

export function cleanProfile(raw: unknown): ChannelProfile {
  const o = (raw ?? {}) as Record<string, unknown>;
  const s = (v: unknown, n: number) => (typeof v === "string" ? v.trim().slice(0, n) : "");
  const list = (v: unknown, n: number, len: number) => (Array.isArray(v) ? v.map((x) => s(x, len)).filter(Boolean).slice(0, n) : []);
  return {
    name: s(o.name, 80),
    niche: s(o.niche, 200),
    audience: s(o.audience, 300),
    tone: s(o.tone, 300),
    aboutMe: s(o.aboutMe, 4000),
    avoid: s(o.avoid, 600),
    contentTypes: list(o.contentTypes, 16, 60),
    insights: list(o.insights, 14, 240),
  };
}

/** A settings change from the page or Jarvis, held to sane bounds. */
export function cleanChannelPatch(raw: Record<string, unknown>, imported: ImportedItem[] = []): Partial<ChannelConfig> {
  const out: Partial<ChannelConfig> = {};
  if (typeof raw.on === "boolean") out.on = raw.on;
  const h = Number(raw.everyHours);
  if ((EVERY_HOURS as readonly number[]).includes(h)) out.everyHours = h;
  if (Number.isFinite(Number(raw.count)) && raw.count !== undefined) out.count = Math.min(6, Math.max(1, Math.round(Number(raw.count))));
  if (Number.isFinite(Number(raw.maxWaiting)) && raw.maxWaiting !== undefined) out.maxWaiting = Math.min(30, Math.max(1, Math.round(Number(raw.maxWaiting))));
  if (typeof raw.characters === "string") out.characters = raw.characters.slice(0, 2000);
  if (typeof raw.postingStyle === "string") out.postingStyle = raw.postingStyle.slice(0, 800);
  if (raw.defaults) out.defaults = cleanRecipe(raw.defaults, imported);
  if (raw.profile) out.profile = cleanProfile(raw.profile);
  return out;
}

export const waitingFor = (ideas: HubIdea[], channelId: string) => ideas.filter((i) => i.channelId === channelId && i.status === "new").length;

/** Channels whose timer has come round, oldest first. */
export function dueChannels(channels: ChannelConfig[], ideas: HubIdea[], now = Date.now()): ChannelConfig[] {
  return channels
    .filter((c) => c.on && c.profile.name)
    .filter((c) => !c.lockedAt || now - Date.parse(c.lockedAt) > RUN_LOCK_MS)
    .filter((c) => !c.nextRunAt || Date.parse(c.nextRunAt) <= now)
    .filter((c) => waitingFor(ideas, c.id) < c.maxWaiting)
    .sort((a, b) => Date.parse(a.nextRunAt ?? "1970") - Date.parse(b.nextRunAt ?? "1970"));
}

/** The channel after a run. A failure retries in an hour rather than waiting out the whole timer. */
export function afterRun(c: ChannelConfig, outcome: { ok: true } | { ok: false; error: string }, now = Date.now()): ChannelConfig {
  const wait = outcome.ok ? c.everyHours : Math.min(1, c.everyHours);
  return {
    ...c,
    lockedAt: null,
    lastRunAt: outcome.ok ? new Date(now).toISOString() : c.lastRunAt,
    nextRunAt: new Date(now + wait * HOUR).toISOString(),
    lastError: outcome.ok ? null : outcome.error.slice(0, 240),
  };
}

const STOP = new Set(["the", "a", "an", "and", "of", "to", "in", "on", "for", "with", "that", "is", "his", "her", "my", "your", "when", "who"]);
const words = (t: string) => new Set(t.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, " ").split(/\s+/).filter((w) => w.length > 2 && !STOP.has(w)));

/** Are these the same idea wearing different words? */
export function similar(a: string, b: string): number {
  const x = words(a);
  const y = words(b);
  if (!x.size || !y.size) return 0;
  let both = 0;
  for (const w of x) if (y.has(w)) both += 1;
  return both / Math.min(x.size, y.size);
}

export function isRepeat(idea: { title: string; story: string }, earlier: { title: string; story: string }[]): boolean {
  return earlier.some((e) => similar(idea.title, e.title) >= 0.75 || similar(`${idea.title} ${idea.story}`, `${e.title} ${e.story}`) >= 0.7);
}

export interface CleanIdeaCtx {
  channelId: string;
  by: HubIdea["by"];
  defaults: Recipe;
  earlier: HubIdea[];
  imported: ImportedItem[];
  /** Only these may be used, when anything has been approved. */
  allowed?: Set<ItemId>;
  makeId: () => string;
  now: string;
}

/** What the model wrote, turned into ideas that can be trusted: real recipe ids, no repeats, no empties. */
export function cleanIdeas(raw: unknown, ctx: CleanIdeaCtx): HubIdea[] {
  const list = Array.isArray((raw as { ideas?: unknown })?.ideas) ? (raw as { ideas: unknown[] }).ideas : Array.isArray(raw) ? raw : [];
  const s = (v: unknown, n: number) => (typeof v === "string" ? v.trim().slice(0, n) : "");
  const out: HubIdea[] = [];
  for (const r of list.slice(0, 10)) {
    const o = (r ?? {}) as Record<string, unknown>;
    const title = s(o.title, 90);
    const story = s(o.story, 900);
    if (!title || story.length < 20) continue;
    if (isRepeat({ title, story }, [...ctx.earlier, ...out])) continue;
    let recipe = cleanRecipe(o.recipe ?? o, ctx.imported, ctx.allowed);
    recipe = { ...ctx.defaults, ...recipe, skills: recipe.skills.length ? recipe.skills : ctx.defaults.skills };
    // A recipe that cannot be made is cut back rather than shown: the workflow
    // is the idea, so the parts that clash with it go.
    if (clashes(recipe, ctx.imported).some((c) => c.level === "block")) recipe = { workflow: recipe.workflow, skills: [] };
    out.push({
      id: ctx.makeId(),
      channelId: ctx.channelId,
      title,
      hook: s(o.hook, 240),
      story,
      beats: (Array.isArray(o.beats) ? o.beats : []).map((b) => s(b, 240)).filter(Boolean).slice(0, 8),
      caption: s(o.caption, 600),
      hashtags: (Array.isArray(o.hashtags) ? o.hashtags : []).map((h) => s(h, 40).replace(/^#/, "").replace(/\s+/g, "")).filter(Boolean).slice(0, 8),
      why: s(o.why, 300),
      recipe,
      status: "new",
      by: ctx.by,
      createdAt: ctx.now,
    });
  }
  return out;
}

const ALLOWED: Record<HubIdeaStatus, HubIdeaStatus[]> = {
  new: ["approved", "saved", "rejected", "created"],
  saved: ["approved", "rejected", "created", "new"],
  approved: ["created", "saved", "rejected"],
  rejected: ["new"],
  created: [],
};

export function decide(ideas: HubIdea[], id: string, status: HubIdeaStatus, now: string, draftId?: string): HubIdea[] {
  const hit = ideas.find((i) => i.id === id);
  if (!hit) throw new Error("That idea isn't in the queue any more.");
  if (hit.status !== status && !ALLOWED[hit.status].includes(status)) throw new Error(`That idea is already ${hit.status}.`);
  return ideas.map((i) => (i.id === id ? { ...i, status, decidedAt: now, ...(draftId ? { draftId } : {}) } : i));
}

/** Everything waiting or kept, plus the newest decided ones as memory of what was pitched. */
export function pruneIdeas(ideas: HubIdea[]): HubIdea[] {
  const live = ideas.filter((i) => i.status === "new" || i.status === "saved" || i.status === "approved");
  const done = ideas
    .filter((i) => i.status === "rejected" || i.status === "created")
    .sort((a, b) => (b.decidedAt ?? b.createdAt).localeCompare(a.decidedAt ?? a.createdAt))
    .slice(0, KEEP_DECIDED);
  return [...live, ...done].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

/** "in 52 m", "in 3 h", "due now". */
export function untilText(iso: string | null, now = Date.now()): string {
  if (!iso) return "not set";
  const ms = Date.parse(iso) - now;
  if (ms <= 0) return "due now";
  const m = Math.round(ms / 60_000);
  if (m < 60) return `in ${m} m`;
  const h = Math.floor(m / 60);
  if (h < 48) return m % 60 && h < 10 ? `in ${h} h ${m % 60} m` : `in ${h} h`;
  return `in ${Math.round(h / 24)} d`;
}

export function everyText(h: number): string {
  if (h < 24) return `Every ${h} h`;
  if (h === 24) return "Every day";
  if (h === 168) return "Every week";
  return `Every ${h / 24} days`;
}
