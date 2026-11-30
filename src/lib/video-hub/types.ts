// ---------------------------------------------------------------------------
// Video Studio hub — the records that join the pieces that already existed.
//
// Nothing here replaces a store. A CHANNEL is a Persona (Personas Studio owns
// who it is, its accounts, its posts and its drafts); a PLANNED VIDEO is that
// persona's Draft; a FINISHED CLIP is the Studio gallery's. What lives here is
// only what none of them had: a channel's idea timer, the idea queue, one
// library record per video, and the test/approval record per workflow, style
// and skill. All four are server documents keyed by account.
// ---------------------------------------------------------------------------

/** Registry ids: wf: workflow · st: style · mv: camera move · fx: effect · im: imported. */
export type ItemId = string;

export interface Recipe {
  workflow?: ItemId;
  style?: ItemId;
  skills: ItemId[];
}

// --- channels ----------------------------------------------------------------

/** What the server needs to think like this channel with every browser closed. */
export interface ChannelProfile {
  name: string;
  niche: string;
  audience: string;
  tone: string;
  aboutMe: string;
  avoid: string;
  contentTypes: string[];
  /** Plain-English lines from this channel's own numbers (analytics.ts). */
  insights: string[];
}

export interface ChannelConfig {
  /** The persona's id. */
  id: string;
  on: boolean;
  everyHours: number;
  /** Ideas per run. */
  count: number;
  /** The timer rests while this many ideas are already waiting on the owner. */
  maxWaiting: number;
  /** Recurring characters and standing rules, in the owner's words. */
  characters: string;
  postingStyle: string;
  defaults: Recipe;
  profile: ChannelProfile;
  lastRunAt: string | null;
  nextRunAt: string | null;
  lastError: string | null;
  /** Set while a run is in flight, so two ticks never run one channel twice. */
  lockedAt?: string | null;
}

export const EVERY_HOURS = [2, 4, 6, 8, 12, 24, 48, 72, 168] as const;

// --- ideas -------------------------------------------------------------------

export type HubIdeaStatus = "new" | "approved" | "saved" | "rejected" | "created";

export interface HubIdea {
  id: string;
  channelId: string;
  title: string;
  hook: string;
  /** The video in 2–4 sentences. */
  story: string;
  beats: string[];
  caption: string;
  hashtags: string[];
  why: string;
  recipe: Recipe;
  status: HubIdeaStatus;
  by: "timer" | "owner" | "jarvis";
  createdAt: string;
  decidedAt?: string;
  /** The planner draft it became. */
  draftId?: string;
}

// --- library -----------------------------------------------------------------

export interface VideoRecord {
  /** The Studio gallery's id when it came from a render here. */
  id: string;
  title: string;
  /** Category label, e.g. "Stories". Derived; the owner can override it. */
  contentType: string;
  recipe: Recipe;
  channelId: string | null;
  draftId?: string;
  ideaId?: string;
  prompt: string;
  spec: string;
  source: "studio" | "upload" | "test";
  createdAt: string;
  mime: string;
  bytes: number;
  durationSec?: number;
  width?: number;
  height?: number;
  /** Where the bytes are kept for every device; absent = only on the device that made it. */
  mediaKey?: string;
  posterKey?: string;
  /** Only while there is no cloud storage. */
  poster?: string;
  tags: string[];
}

// --- registry ----------------------------------------------------------------

export type RegStatus = "experimental" | "testing" | "verified" | "approved" | "disabled";

export interface RegTest {
  id: string;
  at: string;
  kind: "checks" | "render";
  ok: boolean;
  detail: string;
  /** checks: each one by name. */
  checks?: { name: string; ok: boolean; note?: string }[];
  /** render: the clip that proves it, in the library. */
  videoId?: string;
  seconds?: number;
  engine?: string;
}

export interface RegEntry {
  id: ItemId;
  disabled?: boolean;
  /** A render test is running right now, since when. */
  testingSince?: string | null;
  /** Newest first. */
  tests: RegTest[];
  approvedAt?: string | null;
  note?: string;
}

/** A workflow, style or skill brought in by the owner or found in their libraries. */
export interface ImportedItem {
  id: ItemId;
  system: "workflow" | "style" | "skill";
  name: string;
  note: string;
  /** The direction itself. */
  prompt: string;
  from: string;
  addedAt: string;
}

export interface RegistryDoc {
  entries: Record<ItemId, RegEntry>;
  imported: ImportedItem[];
}

export interface HubSnapshot {
  channels: ChannelConfig[];
  ideas: HubIdea[];
  videos: VideoRecord[];
  registry: RegistryDoc;
  ai: boolean;
  /** Videos can be kept where every device (and the posting queue) can reach them. */
  storage: boolean;
  /** Why saving may not last, or null. */
  persistence: string | null;
}

export const EMPTY_REGISTRY: RegistryDoc = { entries: {}, imported: [] };
